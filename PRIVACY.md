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

The extension reads links on HTTP and HTTPS pages, including frames, to
apply file and destination rules. It processes matching locally. It needs
your confirmation before rewriting links or generating a link for a new
server. A rewritten address is visible to the page. Browsers and websites
can request links before you click them. Exclude sensitive sites or use
**Only listed** when you need tighter control.

The packaged default is the maintainers' instance unless the builder
sets `FERRY_ORIGIN`. Check the displayed server before confirming it.
The extension stores rules, approval and the server address in local
browser storage. It uses context menus for individual actions and writes
links to the clipboard on request. Chrome may use an offscreen document
for that write. The extension does not read clipboard contents.

Backups include the address and rules, which may contain private URL
patterns. They exclude approval, browsing history and Ferry tokens.
Import and export happen on the device. Restore the default address or
edit rules in the popup. Remove exported files separately.

## Local proxy

The client listens on loopback. Other processes on the device can connect
without a local password. The client sends its bearer token and target
host or IP and port to the configured Worker. Plain HTTP is visible to
the tunnel operator. For HTTPS via CONNECT or SOCKS5, the application
negotiates TLS directly with the destination through the tunnel. With
`socks5h`, the destination name is resolved at the Worker.

Contact the relevant operator about logs for a particular instance.
Use the [security policy](SECURITY.md) for private vulnerability reports.
