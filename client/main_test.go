package main

import (
	"bytes"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"
)

// Run with make test-client so the tunnel terminates in an actual local Worker.
func startProxy(t *testing.T, token string) string {
	t.Helper()
	worker := os.Getenv("FERRY_TEST_WORKER")
	if worker == "" {
		t.Skip("run make test-client to start workerd")
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { listener.Close() })
	go newProxy("ws://"+worker+"/tunnel", token).serve(listener)
	return listener.Addr().String()
}

func TestForwardProxy(t *testing.T) {
	address := startProxy(t, os.Getenv("FERRY_TOKEN"))
	badAddress := startProxy(t, "incorrect")
	// A connection with no greeting must not block other clients on the shared port.
	idle, err := net.DialTimeout("tcp", address, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer idle.Close()
	payload := bytes.Repeat([]byte("binary\x00content"), 65536)
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "POST" || r.RequestURI != "/upload?q=ferry&x=+%2f" || r.Header.Get("Authorization") != "Bearer upstream" || r.Header.Get("Proxy-Authorization") != "" {
			t.Error("unexpected request or leaked proxy credentials")
		}
		if err := http.NewResponseController(w).EnableFullDuplex(); err != nil {
			t.Error(err)
			return
		}
		w.WriteHeader(http.StatusCreated)
		if _, err := io.Copy(w, r.Body); err != nil {
			t.Error(err)
		}
	})
	for _, tc := range []struct {
		scheme string
		secure bool
	}{
		{"http", false}, {"http", true}, {"socks5h", false}, {"socks5h", true},
	} {
		proxyURL := &url.URL{Scheme: tc.scheme, Host: address}
		badProxy := &url.URL{Scheme: tc.scheme, Host: badAddress}
		secure := tc.secure
		startOrigin := httptest.NewServer
		if secure {
			startOrigin = httptest.NewTLSServer
		}
		origin := startOrigin(handler)
		t.Cleanup(origin.Close)
		// The HTTPS client trusts only the local test server's certificate.
		client := origin.Client()
		client.Timeout = 10 * time.Second
		transport := client.Transport.(*http.Transport)
		transport.Proxy = http.ProxyURL(proxyURL)
		target := origin.URL
		if tc.scheme == "socks5h" && !secure {
			target = strings.Replace(target, "127.0.0.1", "localhost", 1)
		}
		req, err := http.NewRequest("POST", target+"/upload?q=ferry&x=+%2f", bytes.NewReader(payload))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Authorization", "Bearer upstream")
		res, err := client.Do(req)
		if err != nil {
			t.Fatalf("%s via %s: %v", target, proxyURL, err)
		}
		data, err := io.ReadAll(res.Body)
		res.Body.Close()
		if err != nil || res.StatusCode != 201 || !bytes.Equal(data, payload) {
			t.Fatalf("secure=%v: status %d, received %d bytes, error %v", secure, res.StatusCode, len(data), err)
		}
		client.CloseIdleConnections()
		if !secure {
			denied := &http.Client{Transport: &http.Transport{Proxy: http.ProxyURL(badProxy)}, Timeout: 5 * time.Second}
			assertTunnelFailure(t, denied, origin.URL, tc.scheme, "connection not allowed by ruleset")
			origin.Close()
			assertTunnelFailure(t, client, origin.URL, tc.scheme, "host unreachable")
		}
	}
}

func assertTunnelFailure(t *testing.T, client *http.Client, target, scheme, reason string) {
	t.Helper()
	res, err := client.Get(target)
	if scheme == "socks5h" {
		if err == nil {
			res.Body.Close()
			t.Fatal("SOCKS5 unexpectedly reached the destination")
		}
		if !strings.Contains(err.Error(), reason) {
			t.Fatalf("expected %q, got %v", reason, err)
		}
		return
	}
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusBadGateway {
		t.Fatalf("expected 502, got %d", res.StatusCode)
	}
}

func TestSOCKS5IPv6(t *testing.T) {
	address := startProxy(t, os.Getenv("FERRY_TOKEN"))
	listener, err := net.Listen("tcp6", "[::1]:0")
	if err != nil {
		t.Skipf("IPv6 loopback unavailable: %v", err)
	}
	origin := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	origin.Listener.Close()
	origin.Listener = listener
	origin.Start()
	defer origin.Close()
	client := origin.Client()
	client.Timeout = 5 * time.Second
	client.Transport.(*http.Transport).Proxy = http.ProxyURL(&url.URL{Scheme: "socks5h", Host: address})
	res, err := client.Get(origin.URL)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusNoContent {
		t.Fatalf("expected 204, got %d", res.StatusCode)
	}
}

func TestSOCKS5Negotiation(t *testing.T) {
	address := startProxy(t, os.Getenv("FERRY_TOKEN"))
	for _, tc := range []struct {
		name              string
		request, response []byte
	}{
		{"no acceptable method", []byte{5, 1, 2}, []byte{5, 255}},
		{"bind", []byte{5, 1, 0, 5, 2, 0, 1}, []byte{5, 0, 5, 7, 0, 1, 0, 0, 0, 0, 0, 0}},
		{"udp", []byte{5, 1, 0, 5, 3, 0, 1}, []byte{5, 0, 5, 7, 0, 1, 0, 0, 0, 0, 0, 0}},
		{"unknown address type", []byte{5, 1, 0, 5, 1, 0, 2}, []byte{5, 0, 5, 8, 0, 1, 0, 0, 0, 0, 0, 0}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			conn, err := net.DialTimeout("tcp", address, time.Second)
			if err != nil {
				t.Fatal(err)
			}
			defer conn.Close()
			conn.SetDeadline(time.Now().Add(time.Second))
			if _, err := conn.Write(tc.request); err != nil {
				t.Fatal(err)
			}
			got := make([]byte, len(tc.response))
			if _, err := io.ReadFull(conn, got); err != nil || !bytes.Equal(got, tc.response) {
				t.Fatalf("expected %x, got %x, error %v", tc.response, got, err)
			}
		})
	}
}
