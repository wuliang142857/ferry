# Privacy and data flow

Ferry is self-hosted. The operator of each instance determines who can
access it, how logs are retained and which Cloudflare settings apply.

## Web links

The homepage constructs links in your browser. Opening a link sends the
destination URL, including its query string, to the selected Worker.
A signed link may grant access to a private file. Your browser, anyone you
share the link with, the instance operator and hosting infrastructure may
have access to it. Do not put credentials in the URL.

The Worker reads the request and response for URL downloads. It removes
the Ferry download token before contacting the destination and forwards
upstream credentials to the requested origin. On a cross-origin redirect
it retains only the [documented download headers](README.md#limit-destinations).
Its application log records the HTTP method and response status. Provider
logs, browser history and operator analytics have separate settings.

## Browser extension

Starting with 0.8.0, Ferry checks HTTP and HTTPS links locally on user
activation, including in frames. Page links stay intact. Automatic routing
and right-click proxy actions require approval of the chosen HTTPS server.
An approved server receives the requested URL including query parameters
and can read the file. Use public downloads. Choose **Right-click only** for
manual control or **Turn off Ferry** to stop new transfers.

Official builds suggest the maintainers’ public instance. A custom build
can set `FERRY_ORIGIN`. Rules, server choice and approval stay in local
browser storage. Backups exclude approval and may include sensitive URL
patterns. Importing any backup requires fresh consent. Chrome may use an
offscreen document to copy a link. Ferry never reads your clipboard.

Open **Privacy policy** in setup for the complete offline notice. The
Worker serves the [same policy](worker/src/privacy.html) at `/privacy/`.
Our use of information received from Google APIs complies with the
[Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/limited-use),
including its Limited Use requirements.

## Local proxy

The client listens on loopback. Other processes on the device can connect
without a local password. The client sends its bearer token and target
host or IP and port to the configured Worker. Plain HTTP is visible to
the tunnel operator. For HTTPS via CONNECT or SOCKS5, the application
negotiates TLS directly with the destination through the tunnel. With
`socks5h`, the destination name is resolved at the Worker.

Contact the relevant operator about logs for a particular instance.
Use the [security policy](SECURITY.md) for private vulnerability reports.
