package main

import (
	"bytes"
	"crypto/sha256"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strconv"
	"sync/atomic"
	"testing"
	"time"
)

// Exercise the same interrupted download through both link formats and the
// mixed port. Use a non-aligned offset so a repeated or missing byte is visible.
func TestDownloadResume(t *testing.T) {
	proxyAddr := startProxy(t, os.Getenv("FERRY_TOKEN"))
	worker := "http://" + os.Getenv("FERRY_TEST_WORKER")
	const size = 16<<20 + 37
	const offset = 3<<20 + 11
	file := make([]byte, size)
	for i := range file {
		file[i] = byte(i ^ i>>8 ^ i>>16 ^ i>>24)
	}
	digest := sha256.Sum256(file)
	t.Logf("%d bytes, SHA-256 %x, resume at %d", size, digest, offset)

	for _, route := range []string{"path", "query", "http", "connect", "socks5h"} {
		t.Run(route, func(t *testing.T) {
			var changed atomic.Bool
			start := httptest.NewServer
			if route == "connect" {
				start = httptest.NewTLSServer
			}
			origin := start(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/octet-stream")
				w.Header().Set("ETag", `"v1"`)
				if r.URL.Path == "/ignore" {
					w.Header().Set("Content-Length", strconv.Itoa(size))
					w.Write(file)
					return
				}
				if changed.Load() {
					w.Header().Set("ETag", `"v2"`)
					http.ServeContent(w, r, "file", time.Time{}, bytes.NewReader(file[1:]))
					return
				}
				http.ServeContent(w, r, "file", time.Time{}, bytes.NewReader(file))
			}))
			defer origin.Close()
			redirect := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				http.Redirect(w, r, origin.URL+r.URL.Path, http.StatusFound)
			}))
			defer redirect.Close()

			client := origin.Client()
			client.Timeout = 15 * time.Second
			switch route {
			case "path", "query":
				// The Worker must follow the redirect without sending the client to the origin.
				client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
			case "http", "connect":
				client.Transport.(*http.Transport).Proxy = http.ProxyURL(&url.URL{Scheme: "http", Host: proxyAddr})
			case "socks5h":
				client.Transport.(*http.Transport).Proxy = http.ProxyURL(&url.URL{Scheme: "socks5h", Host: proxyAddr})
			}

			get := func(path string, from int, tag string, status int, contentRange string) *http.Response {
				t.Helper()
				target := redirect.URL + path
				switch route {
				case "path":
					target = worker + "/" + target
				case "query":
					target = worker + "/?q=" + url.QueryEscape(target)
				}
				req, err := http.NewRequest("GET", target, nil)
				if err != nil {
					t.Fatal(err)
				}
				req.Header.Set("Accept-Encoding", "identity")
				if from >= 0 {
					req.Header.Set("Range", fmt.Sprintf("bytes=%d-", from))
				}
				if tag != "" {
					req.Header.Set("If-Range", tag)
				}
				res, err := client.Do(req)
				if err != nil {
					t.Fatal(err)
				}
				if res.StatusCode != status || res.Header.Get("Content-Range") != contentRange {
					res.Body.Close()
					t.Fatalf("%s from %d with %q: got %d %q, want %d %q", path, from, tag,
						res.StatusCode, res.Header.Get("Content-Range"), status, contentRange)
				}
				return res
			}

			full := get("/file", -1, "", 200, "")
			checkDownload(t, nil, full.Body, size, digest)

			first := get("/file", -1, "", 200, "")
			prefix := make([]byte, offset)
			_, err := io.ReadFull(first.Body, prefix)
			first.Body.Close()
			if err != nil {
				t.Fatal(err)
			}
			tag := first.Header.Get("ETag")
			if tag != `"v1"` || first.Header.Get("Accept-Ranges") != "bytes" {
				t.Fatalf("missing resume metadata: %v", first.Header)
			}

			suffix := get("/file", offset, tag, 206, fmt.Sprintf("bytes %d-%d/%d", offset, size-1, size))
			if suffix.Header.Get("ETag") != tag {
				suffix.Body.Close()
				t.Fatal("validator changed on partial response")
			}
			checkDownload(t, prefix, suffix.Body, size, digest)

			invalid := get("/file", size, "", 416, fmt.Sprintf("bytes */%d", size))
			invalid.Body.Close()
			ignored := get("/ignore", offset, tag, 200, "")
			checkDownload(t, nil, ignored.Body, size, digest)

			changed.Store(true)
			replacement := get("/file", offset, tag, 200, "")
			if replacement.Header.Get("ETag") != `"v2"` {
				replacement.Body.Close()
				t.Fatal("expected a new validator")
			}
			checkDownload(t, nil, replacement.Body, size-1, sha256.Sum256(file[1:]))
		})
	}
}

func checkDownload(t *testing.T, prefix []byte, body io.ReadCloser, size int, digest [32]byte) {
	t.Helper()
	defer body.Close()
	hash := sha256.New()
	n, err := io.Copy(hash, io.MultiReader(bytes.NewReader(prefix), body))
	if err != nil || n != int64(size) || !bytes.Equal(hash.Sum(nil), digest[:]) {
		t.Fatalf("received %d bytes, SHA-256 %x, error %v", n, hash.Sum(nil), err)
	}
}
