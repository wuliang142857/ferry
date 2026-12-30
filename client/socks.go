package main

import (
	"bytes"
	"context"
	"encoding/binary"
	"io"
	"net"
	"net/http"
	"regexp"
	"strconv"
	"time"
)

// RFC 1928 reply codes.
const (
	socksOK          = 0
	socksFailure     = 1
	socksDenied      = 2
	socksUnreachable = 4
	socksUnsupported = 7
	socksBadAddress  = 8
)

var domainName = regexp.MustCompile(`^[a-zA-Z0-9.-]+$`)

func (p *proxy) serveSOCKS(conn net.Conn) {
	var greeting [2]byte
	if _, err := io.ReadFull(conn, greeting[:]); err != nil || greeting[0] != 5 {
		return
	}
	methods := make([]byte, greeting[1])
	if _, err := io.ReadFull(conn, methods); err != nil {
		return
	}
	// The loopback client uses no local authentication. Ferry authenticates to the Worker.
	if bytes.IndexByte(methods, 0) < 0 {
		conn.Write([]byte{5, 0xff})
		return
	}
	if _, err := conn.Write([]byte{5, 0}); err != nil {
		return
	}

	target, status := readTarget(conn)
	if status != socksOK {
		replySOCKS(conn, status)
		return
	}

	conn.SetDeadline(time.Time{})
	remote, err := p.dial(context.Background(), "tcp", target)
	if err != nil {
		status := byte(socksFailure)
		switch err {
		case tunnelRejection(http.StatusUnauthorized), tunnelRejection(http.StatusForbidden):
			status = socksDenied
		case tunnelRejection(http.StatusBadGateway):
			status = socksUnreachable
		}
		replySOCKS(conn, status)
		return
	}
	defer remote.Close()
	if replySOCKS(conn, socksOK) == nil {
		bridge(conn, conn, remote)
	}
}

func readTarget(r io.Reader) (string, byte) {
	var header [4]byte
	if _, err := io.ReadFull(r, header[:]); err != nil || header[0] != 5 || header[2] != 0 {
		return "", socksFailure
	}
	if header[1] != 1 { // TCP CONNECT only.
		return "", socksUnsupported
	}

	var host string
	switch header[3] {
	case 1, 4:
		size := net.IPv4len
		if header[3] == 4 {
			size = net.IPv6len
		}
		ip := make(net.IP, size)
		if _, err := io.ReadFull(r, ip); err != nil {
			return "", socksFailure
		}
		host = ip.String()
	case 3:
		// Forward the name unchanged for DNS resolution at the Worker.
		var size [1]byte
		if _, err := io.ReadFull(r, size[:]); err != nil {
			return "", socksFailure
		}
		name := make([]byte, size[0])
		if _, err := io.ReadFull(r, name); err != nil || !domainName.Match(name) {
			return "", socksBadAddress
		}
		host = string(name)
	default:
		return "", socksBadAddress
	}
	var port uint16
	if err := binary.Read(r, binary.BigEndian, &port); err != nil || port == 0 {
		return "", socksFailure
	}
	return net.JoinHostPort(host, strconv.Itoa(int(port))), socksOK
}

func replySOCKS(w io.Writer, status byte) error {
	// The Worker does not expose its outbound socket address.
	_, err := w.Write([]byte{5, status, 0, 1, 0, 0, 0, 0, 0, 0})
	return err
}
