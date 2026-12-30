package main

import (
	"bufio"
	"net"
	"net/http"
	"time"
)

const handshakeTimeout = 10 * time.Second

// Pass HTTP connections to net/http after inspecting the first byte.
type httpListener struct {
	net.Listener
	ready chan net.Conn
	done  chan struct{}
}

func (l *httpListener) Accept() (net.Conn, error) {
	select {
	case conn := <-l.ready:
		return conn, nil
	case <-l.done:
		return nil, net.ErrClosed
	}
}

type bufferedConn struct {
	net.Conn
	reader *bufio.Reader
}

func (c *bufferedConn) Read(b []byte) (int, error) {
	return c.reader.Read(b)
}

func (p *proxy) serve(listener net.Listener) error {
	httpSide := &httpListener{listener, make(chan net.Conn), make(chan struct{})}
	defer close(httpSide.done)
	server := &http.Server{Handler: p, ReadHeaderTimeout: handshakeTimeout}
	go server.Serve(httpSide)

	for {
		conn, err := listener.Accept()
		if err != nil {
			return err
		}
		// An idle client must not delay protocol detection for other connections.
		go p.route(conn, httpSide)
	}
}

func (p *proxy) route(conn net.Conn, httpSide *httpListener) {
	conn.SetDeadline(time.Now().Add(handshakeTimeout))
	reader := bufio.NewReader(conn)
	first, err := reader.Peek(1)
	if err != nil {
		conn.Close()
		return
	}
	buffered := &bufferedConn{conn, reader}
	if first[0] == 5 {
		defer conn.Close()
		p.serveSOCKS(buffered)
		return
	}
	conn.SetDeadline(time.Time{})
	select {
	case httpSide.ready <- buffered:
	case <-httpSide.done:
		conn.Close()
	}
}
