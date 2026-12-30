// Ferry serves HTTP and SOCKS5 on one loopback port.
package main

import (
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/coder/websocket"
)

type proxy struct {
	endpoint  string
	token     string
	httpProxy *httputil.ReverseProxy
}

type tunnelRejection int

func (status tunnelRejection) Error() string {
	return fmt.Sprintf("Worker refused tunnel: HTTP %d", status)
}

// Never inherit HTTP_PROXY or HTTPS_PROXY here. They may point back to Ferry.
var direct = &http.Client{
	Transport:     &http.Transport{},
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func (p *proxy) dial(ctx context.Context, _ string, address string) (net.Conn, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	ws, resp, err := websocket.Dial(ctx, p.endpoint, &websocket.DialOptions{
		HTTPClient: direct,
		HTTPHeader: http.Header{
			"Authorization":  {"Bearer " + p.token},
			"X-Ferry-Target": {address},
		},
	})
	if err != nil {
		if resp != nil {
			err = tunnelRejection(resp.StatusCode)
			log.Print(err)
		} else {
			log.Print("Unable to reach the Worker")
		}
		return nil, err
	}
	// The transport can reuse this socket after the dial context is canceled.
	return websocket.NetConn(context.Background(), ws, websocket.MessageBinary), nil
}

func (p *proxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodConnect {
		if r.URL.Scheme != "http" || r.URL.Host == "" || r.URL.User != nil {
			http.Error(w, "Expected an absolute HTTP URL.", http.StatusBadRequest)
			return
		}
		// An upstream can start responding while the transport is still uploading.
		// Do not let the HTTP/1 server drain the rest of the request body.
		if err := http.NewResponseController(w).EnableFullDuplex(); err != nil {
			http.Error(w, "Unable to stream the request.", http.StatusInternalServerError)
			return
		}
		p.httpProxy.ServeHTTP(w, r)
		return
	}

	if _, _, err := net.SplitHostPort(r.Host); err != nil {
		http.Error(w, "Expected a host and port.", http.StatusBadRequest)
		return
	}
	remote, err := p.dial(r.Context(), "tcp", r.Host)
	if err != nil {
		http.Error(w, "Ferry tunnel unavailable.", http.StatusBadGateway)
		return
	}
	defer remote.Close()
	local, buffered, err := http.NewResponseController(w).Hijack()
	if err != nil {
		http.Error(w, "Unable to start tunnel.", http.StatusInternalServerError)
		return
	}
	defer local.Close()
	if _, err := io.WriteString(local, "HTTP/1.1 200 Connection Established\r\n\r\n"); err != nil {
		return
	}

	// The HTTP parser may already have buffered part of the TLS handshake.
	bridge(local, buffered.Reader, remote)
}

func bridge(local io.Writer, input io.Reader, remote net.Conn) {
	done := make(chan struct{}, 2)
	go func() { io.Copy(remote, input); done <- struct{}{} }()
	go func() { io.Copy(local, remote); done <- struct{}{} }()
	<-done
}

const defaultWorker = "https://ferry.vibelab.tools"

func loadToken(worker string) string {
	if token := os.Getenv("FERRY_TOKEN"); token != "" {
		return token
	}
	// Never send the saved Ferry credential to a custom endpoint.
	if worker != defaultWorker {
		log.Fatal("Set FERRY_TOKEN for a custom Worker.")
	}
	home, err := os.UserHomeDir()
	if err != nil {
		log.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(home, ".config", "ferry", "token"))
	if err != nil || len(strings.TrimSpace(string(data))) == 0 {
		log.Fatal("Set FERRY_TOKEN or save the tunnel token in ~/.config/ferry/token.")
	}
	return strings.TrimSpace(string(data))
}

func main() {
	port := flag.Int("port", 18080, "local HTTP and SOCKS5 proxy port")
	worker := flag.String("worker", defaultWorker, "Worker base URL")
	showVersion := flag.Bool("version", false, "print the Ferry version and exit")
	flag.Parse()
	if *showVersion {
		fmt.Println("Ferry v" + version)
		return
	}
	u, err := url.Parse(*worker)
	if err != nil || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" ||
		(u.Path != "" && u.Path != "/") {
		log.Fatal("Expected a Worker base URL.")
	}
	switch {
	case u.Scheme == "https":
		u.Scheme = "wss"
	case u.Scheme == "http" && net.ParseIP(u.Hostname()).IsLoopback():
		u.Scheme = "ws"
	default:
		log.Fatal("Use HTTPS for the Worker or HTTP on a loopback address.")
	}
	u.Path = "/tunnel"
	p := newProxy(u.String(), loadToken(*worker))
	listener, err := net.Listen("tcp4", fmt.Sprintf("127.0.0.1:%d", *port))
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("Ferry listening on http://%s and socks5://%s\n", listener.Addr(), listener.Addr())
	log.Fatal(p.serve(listener))
}

func newProxy(endpoint, token string) *proxy {
	p := &proxy{endpoint: endpoint, token: token}
	p.httpProxy = &httputil.ReverseProxy{
		Rewrite: func(req *httputil.ProxyRequest) {
			req.Out.URL.RawQuery = req.In.URL.RawQuery
			req.Out.Header.Del("Proxy-Authorization")
		},
		Transport: &http.Transport{
			DialContext:        p.dial,
			DisableCompression: true,
			IdleConnTimeout:    60 * time.Second,
		},
		ErrorHandler: func(w http.ResponseWriter, _ *http.Request, _ error) {
			http.Error(w, "Ferry tunnel unavailable.", http.StatusBadGateway)
		},
	}
	return p
}
