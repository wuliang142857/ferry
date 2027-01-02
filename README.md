# Ferry — A lightweight, self-hosted download proxy powered by Cloudflare Workers.

> One deployment. Web, browser, and CLI.

[![Check and package](https://github.com/wuliang142857/ferry/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/wuliang142857/ferry/actions/workflows/check.yml)
[![CodeQL workflow](https://github.com/wuliang142857/ferry/actions/workflows/codeql.yml/badge.svg)](https://github.com/wuliang142857/ferry/actions/workflows/codeql.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/wuliang142857/ferry/badge)](https://scorecard.dev/viewer/?uri=github.com/wuliang142857/ferry)
[![License](https://img.shields.io/github/license/wuliang142857/ferry)](LICENSE)

> [!TIP]
> **[Try Ferry in your browser →](https://ferry.vibelab.tools/)**
>
> No installation or Cloudflare account required. Choose **Use example** or
> paste a public download URL, then click **Copy** and open the link in a new tab.
> For private links, [deploy your own instance](#deploy-to-cloudflare).

Ferry streams a file from its original host through your Cloudflare Worker.
For a single download, [create a link](#create-a-link) and share it with
someone who has no client installed. For repeated downloads, the Chrome
and Firefox extensions can route matching clicks automatically. For tools
that expect a proxy, the Go client serves HTTP, HTTPS CONNECT and SOCKS5
on one local port.

## When should I use Ferry?

**Can I download GitHub release assets?** Yes. Copy the asset URL from a
public release into **Destination URL**. If you restrict destinations,
allow the redirect hosts as well. Choose the file link, since a release
page URL downloads the page itself.

**Which download links does Ferry support?** Use a direct HTTP or HTTPS
link to a file, such as a release archive, a dataset or a PDF. If you run
your own Worker, you can [restrict downloads to specific domains](#limit-destinations).

**Will every download be faster?** Transfer speeds depend on the route and
the upstream server. Some hosts block Cloudflare traffic. Test a representative
file on your own connection and [verify its checksum](#get-prebuilt-packages).

**Can I use a private link?** Anyone with a Ferry link can read the original
URL and query string. Keep signed URLs off the public demo. On your own Worker,
[require a download token](#require-a-download-token) for scripted downloads.
The browser extensions require anonymous downloads.

## Quick links

| What you want to do | Where to start |
| --- | --- |
| Run your own instance | [Deploy to Cloudflare](#deploy-to-cloudflare) |
| Download a client or browser package | [Get prebuilt packages](#get-prebuilt-packages) |
| Update an existing installation | [Upgrade Ferry](#upgrade-ferry) |
| Restrict who can download or which hosts Ferry can reach | [Control access](#control-access) |
| Share a download link | [Create a link](#create-a-link) |
| Continue a partial download | [Resume a download](#resume-a-download) |
| Use curl, Git or other tools with proxy settings | [Run the local proxy](#run-the-local-proxy) |
| Route download clicks in Chrome or Firefox | [Install the extension](#install-the-extension) |
| Run Ferry on your machine | [Run locally](#run-locally) |

## Deploy to Cloudflare

You need a Cloudflare account with a [workers.dev subdomain](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/).
You can serve download links without Go, a custom domain or a tunnel token.

**Downloads are public by default.** If you need to restrict destinations
from the first request, [set the host allowlist](#control-access) in your
checkout before [deploying from the terminal](#deploy-from-the-terminal).
The [optional tunnel](#enable-the-tunnel) stays off until you set its secret.

### Deploy from your browser

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/wuliang142857/ferry)

1. Sign in to Cloudflare and select the account that will run Ferry.
2. Connect GitHub or GitLab. Choose a new repository for your copy of
   Ferry and an unused Worker name.
3. Keep the default build and deploy commands. Select **Deploy**.
4. When the build succeeds, open your Worker's `workers.dev` URL and
   [verify your instance](#verify-your-instance).

Cloudflare connects the new repository to Workers Builds. Make future
changes in your copy. Pushing to its production branch triggers a deployment.

### Deploy from the terminal

Install Make and Node.js 22.19 or later with npm. From the root of a fresh
checkout, run one command.

```sh
make deploy
```

Make installs the locked npm dependencies, checks the Worker and runs
Wrangler. Follow the [Cloudflare sign-in prompts](https://developers.cloudflare.com/workers/wrangler/commands/general/#login)
if needed and select your account.

The default Worker name is **`ferry-worker`**. Subsequent deployments update
that Worker in the selected account. If the name is already in use for another
service, change the top-level `name` in [wrangler.toml](wrangler.toml) first.
Use `make worker` to check and bundle the Worker without publishing it.

### Verify your instance

Copy the HTTPS origin from the Cloudflare dashboard or Wrangler output.
Open it and click **Use example**. The generated link should start with
your own hostname. Copy it into a new tab. Your browser should download
the Example Domain HTML file.

To check from a terminal, replace the example below with
your own address, without a trailing slash. Keep this variable set in the
terminal where you run the client or build the extension.

```sh
export FERRY_ORIGIN=https://ferry-worker.your-subdomain.workers.dev
curl --noproxy '*' -I "$FERRY_ORIGIN/"
curl --noproxy '*' -fsS --compressed "$FERRY_ORIGIN/https://example.com/"
curl --noproxy '*' -i "$FERRY_ORIGIN/tunnel"
```

Expect a 200 response for the homepage and the Example Domain page for the
second request. On a fresh deployment, the last request should return
HTTP `404` with the message `Tunnel disabled.` After you enable the tunnel,
the same request without a token returns `401`.

`FERRY_ORIGIN` selects the instance for `make proxy` and the packaged default
for `make extensions`. Both default to the [maintainers' instance](https://ferry.vibelab.tools/).
You can change the [installed extension's address](#install-the-extension)
through the toolbar. These settings do not select a Worker for deployment or secret changes.

### Use a custom domain (optional)

Choose an unused hostname in a Cloudflare zone you control. To serve Ferry
only on that hostname, change the **top-level** `workers_dev` setting to
`false` and insert this block before `[env.maintainer]` in `wrangler.toml`.

```toml
[[routes]]
pattern = "ferry.example.com"
custom_domain = true
```

Run `make deploy` again. Cloudflare provisions [DNS and TLS for the custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
Update `FERRY_ORIGIN` for the client and change the address in the extension
setup page. The homepage generates links using the address you opened.

## Get prebuilt packages

Open **Downloads** on the [Ferry homepage](https://ferry.vibelab.tools/) to
download the Chrome or Firefox extension or choose a Go client for your
operating system and processor. The menu links to the version running on
that instance. For other versions, see [GitHub Releases](https://github.com/wuliang142857/ferry/releases).

Download `SHA256SUMS`, `SOURCE.txt` and the ZIPs you need from one build.
Check the Git revision in `SOURCE.txt` against the release or workflow run.
For a full set, run the following command in the download directory.

```sh
shasum -a 256 -c SHA256SUMS
```

For one ZIP, run `shasum -a 256 filename.zip` and compare the entire digest
with its line in `SHA256SUMS`. On Windows use
`Get-FileHash .\filename.zip -Algorithm SHA256` in PowerShell.

- Choose `darwin` for macOS, `linux` for Linux or `windows` for Windows.
  Choose `arm64` for Apple silicon or ARM64, and `amd64` for x86-64.
  Extract the executable, rename it to `ferry` or `ferry.exe` and follow
  [Start the client](#start-the-client).
- Browser ZIPs start with `ferry-downloads-`. Follow
  [Install the extension](#install-the-extension) using
  the matching Chrome or Firefox archive.

## Upgrade Ferry

**`make deploy` updates the Worker and its homepage.** The Go client and
browser extension run on your devices and update separately. If you only
use links from someone else's instance, the operator handles the upgrade.

Run the following steps from the updated checkout for the components you use.

- **Worker.** Keep your settings in [`wrangler.toml`](wrangler.toml). Confirm
  the account, Worker name, routes and host allowlist before running
  `make deploy`. Reuse the existing tokens. [Verify the instance](#verify-your-instance)
  and run the range check below.
- **Go client.** Stop the old process and [start the client](#start-the-client)
  with the same origin, token and port. `make proxy` rebuilds it. For a
  standalone install, run `make client`, replace the executable with
  `build/client/ferry` and restart it. The startup line should list
  [HTTP and SOCKS5](#send-traffic-through-the-proxy) on the same port.
- **Browser extension.** [Export settings](#back-up-or-move-your-settings)
  if your version supports it. Set `FERRY_ORIGIN` and run `make extensions`.
  In Chrome, replace the contents of the unpacked folder and click **Reload**
  at `chrome://extensions`. In Firefox, [load the new ZIP](#install-the-extension).
  Refresh open tabs and check the address in the popup.

Starting with 0.7.0, the release tag, Go client and both browser extensions
share one version. Run `ferry --version` to check the client and open your
browser's extension manager to check Ferry Downloads. You can compare both
with the version in `SOURCE.txt`.

### Check browser support for range requests

Use your Worker address and a destination allowed by your host policy.
The Worker answers this preflight without fetching the file.

```sh
curl -sS -i -X OPTIONS "$FERRY_ORIGIN/https://example.com/" \
  -H 'Origin: https://app.example' \
  -H 'Access-Control-Request-Method: GET' \
  -H 'Access-Control-Request-Headers: range, if-range'
```

Expect `204` with both `range` and `if-range` in
`Access-Control-Allow-Headers`. This confirms that a browser can send the
headers. The [download response](#resume-a-download) tells you whether
the origin honored the range.

## Control access

Upgrading without new settings keeps existing links and clients working.
The homepage stays public. Choose either control below or combine them.

### Limit destinations

Add a comma-separated list to [wrangler.toml](wrangler.toml) before the
first environment or route table, then run `make deploy`.

```toml
[vars]
FERRY_ALLOWED_HOSTS = "example.com, *.example.com, assets.example.net"
```

An exact name covers only that host. `*.example.com` covers subdomains
at any depth and excludes the bare domain. Names ignore case. Omit schemes,
ports and paths. For a named environment, use its own
[`[env.<name>.vars]` table](https://developers.cloudflare.com/workers/configuration/environment-variables/).

Ferry checks both download URL formats, every redirect and the hostname
requested when a client opens a tunnel. Include any download CDN hosts.
An unlisted host returns 403 even with a valid token. The check covers
hostnames on any port. It does not filter resolved IPs or inspect traffic
inside a tunnel. Browser extension rules cannot override it.

Ferry follows up to ten redirects with or without a host list. Across
origins it keeps only `Accept`, `Accept-Language`, `Range`, `If-Range` and
`User-Agent` from the original request. Cookies, authorization and custom
headers stay at the original origin.
Redirects that require replaying a streamed upload return 502.

### Require a download token

**Normal clicks from the homepage and extension will return 401** when you
enable this option. Use the allowlist alone to keep links shareable.

After deploying the Worker, run `make download-secret` and paste a new random
token at the prompt. This sets the [Worker secret](https://developers.cloudflare.com/workers/configuration/secrets/)
`FERRY_DOWNLOAD_TOKEN` immediately. Use a different value from the tunnel's
`FERRY_TOKEN`. An initial deployment without this secret accepts anonymous
downloads until the secret takes effect.

In Bash, send the token directly to your Worker with curl.

```bash
read -rsp 'Ferry download token: ' FERRY_DOWNLOAD_TOKEN
echo
printf 'X-Ferry-Download-Token: %s\n' "$FERRY_DOWNLOAD_TOKEN" |
  curl -fS --header @- "$FERRY_ORIGIN/https://example.com/"
unset FERRY_DOWNLOAD_TOKEN
```

Ferry removes `X-Ferry-Download-Token` before forwarding. Keep `Authorization`
for the destination. Never put the download token in a URL. Browser preflights
for allowed destinations, methods and headers return 204 locally. The actual
request still needs the token, including ordinary OPTIONS requests.

Run `make download-secret` again to rotate the token. To restore anonymous
downloads, run `make remove-download-secret`. Both commands affect the
selected Worker immediately and leave the host list and tunnel token intact.

### Limit abuse on a public instance

Anyone who can reach an unrestricted instance can use your Worker for
downloads. For a small team, start with a dedicated hostname and
`FERRY_ALLOWED_HOSTS` set to the exact download and CDN hosts. Use a
download token for scripts that can send a header. Keep the tunnel
disabled unless your clients need it.

For a custom domain on your Cloudflare zone, add a
[rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/)
for Ferry. For example, on a dedicated host, match
`http.host eq "ferry.example.com"` where your plan supports this expression.
Count by source IP. A starting point for light personal use is 30 requests
per 10 seconds, with a 10-second block if available. Choose values your
plan supports and review actual traffic before enforcing them.

- Test normal downloads and multiple range requests from the same IP.
  Shared networks, parallel transfers and retries can reach a threshold
  quickly. A block can interrupt a resume or a new tunnel connection.
- A zone rule covers matching traffic on that zone. Disable any other
  public entry point, including `workers.dev`, if it would bypass the rule.
  On a standalone `workers.dev` address, use the built-in access controls.
- Check requests, CPU time, errors and subrequests in Cloudflare. Redirects
  and retries add work. Request counts do not cap bytes or the lifetime of
  an open connection. Review [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
  and [pricing](https://developers.cloudflare.com/workers/platform/pricing/) for your account.

If traffic spikes, restrict the allowed destinations first. An empty
allowlist blocks downloads and new tunnels. Review the impact on existing
users before deploying the change.

## Create a link

Paste an HTTP or HTTPS address into **Destination URL** and click **Copy**.
The browser builds the link locally. The Worker fetches the destination when
someone opens it. You can also construct a link directly.

```sh
curl -fS "$FERRY_ORIGIN/https://example.com/?q=books&page=2"
```

In this form the entire query belongs to the destination, including `q`.
For scripts, you can instead pass the full destination as a single encoded
query parameter. Let curl encode it once.

```sh
curl -fSG "$FERRY_ORIGIN/" --data-urlencode 'q=https://example.com/?q=books&page=2'
```

Ferry streams downloads and preserves upstream error statuses. HTML, SVG
and XML responses download as attachments. Ferry removes upstream cookies
and site settings from responses and applies a sandbox policy to downloads.
These restrictions apply to generated links. The homepage and authenticated
tunnel work independently.

Ferry follows redirects. It rejects URLs with embedded usernames or passwords. Anyone with
the link can read the destination and its query string. Treat signed download
links as private.

## Resume a download

Ferry forwards byte ranges. Your download tool saves the partial file and
requests the remaining bytes. The final origin must support ranges and
still serve the same file, including after any redirects.

For example, set `URL` to a Ferry link. Save the response headers with the
first download and keep the same encoding for every request.

```sh
curl -fS -H 'Accept-Encoding: identity' -D original.headers -o file.part "$URL"
```

If the transfer stops, record the size of `file.part` in bytes. Find the
`ETag` in the final response in `original.headers`. Replace `"v1"` below
with that exact value, including the quotes.

**Restart from scratch** if the original response had no `ETag`, the tag
starts with `W/`, or a redirect now points to a different file. Some
servers send a strong tag only on `206` responses. You can use it if that
response supplied the bytes you saved. A tag from a later request cannot
identify an earlier partial file.

```sh
curl -fS -H 'Accept-Encoding: identity' -H 'If-Range: "v1"' \
  -C - -D resume.headers -o file.part "$URL"
```

For the local proxy, use the original destination URL and add
`-L --proxy http://127.0.0.1:18080` to both commands. Check the final
response in `resume.headers` against the byte count you recorded.

| Final response | What to do |
| --- | --- |
| `206 Partial Content` | Check that `Content-Range` starts at the saved byte count, the total matches the original size and the tag still matches. Discard a mismatched result. |
| `200 OK` | The file changed or the origin ignored the range. Download the full file to a fresh path. Never append this response. |
| `416 Range Not Satisfiable` | Compare the local size with the total in `Content-Range: bytes */N`. If they match, verify the checksum. Otherwise restart. |

Before using the file, check its final size and compare its SHA-256 with
the publisher's checksum when available.

## Run the local proxy

The Go client accepts HTTP, HTTPS CONNECT and SOCKS5 on **one port**,
`127.0.0.1:18080`. It detects the protocol on each connection and opens
an authenticated WebSocket to your Worker. Your application still verifies
the destination certificate for HTTPS. No local CA is required.

### Enable the tunnel

If you operate the Worker, generate a long random token in a password manager.
Choose one way to add it to the deployed Worker.

- **Dashboard.** Open your Worker, go to **Settings → Variables and Secrets**
  and add a **Secret** named `FERRY_TOKEN`. Paste the token and select
  **Deploy**. Keep the token out of the repository and build settings.
- **Terminal.** From the same checkout and Cloudflare account you used to
  deploy, run the following command and paste the token at the prompt.

```sh
make secret
```

Both methods set the [Worker secret](https://developers.cloudflare.com/workers/configuration/secrets/)
`FERRY_TOKEN` and deploy a new version immediately. Share the token only with
authorized clients. Replacing it requires updating and restarting the clients.
If someone else operates the Worker, get the token from them and skip this step.

### Start the client

Install Go 1.26 or later to build from source. In Bash, set your own Worker
origin and enter the token at the hidden prompt. Keep this terminal open.

```bash
export FERRY_ORIGIN=https://ferry-worker.your-subdomain.workers.dev
read -rsp 'Ferry tunnel token: ' FERRY_TOKEN
echo
FERRY_TOKEN="$FERRY_TOKEN" make proxy
unset FERRY_TOKEN
```

With a prebuilt binary, replace the `make proxy` line with
`FERRY_TOKEN="$FERRY_TOKEN" ./ferry -worker "$FERRY_ORIGIN"`. To change the
shared port, use `make proxy FERRY_PORT=18081`, `make local FERRY_PORT=18081`
or add `-port 18081` to the binary command. Update your applications to match.

When `FERRY_TOKEN` is unset, the client can read `~/.config/ferry/token` for
the default instance only. Keep that file readable only by your user.

### Send traffic through the proxy

Once Ferry prints both proxy URLs, try either command in a second terminal.

```sh
curl --noproxy '' --proxy http://127.0.0.1:18080 -vI https://github.com/robots.txt
curl --noproxy '' --proxy socks5h://127.0.0.1:18080 -vI https://github.com/robots.txt
```

For SOCKS5 applications, set the host to `127.0.0.1`, port to `18080` and
authentication to **None**. Ferry handles Worker authentication. In curl,
`socks5h://` sends the hostname to the Worker for DNS resolution.
`socks5://` resolves it locally and sends the IP address. Use `socks5h://`
when the Worker allowlist contains hostnames. Ferry supports TCP CONNECT
for domains, IPv4 and IPv6. BIND and UDP are unsupported.

For tools that read HTTP proxy variables, run this in a fresh terminal.

```sh
export http_proxy=http://127.0.0.1:18080
export https_proxy=http://127.0.0.1:18080
export no_proxy="localhost,127.0.0.1,::1${no_proxy:+,$no_proxy}"
curl -IL http://github.com/robots.txt
```

Both variables use `http://` to select HTTP on the shared port.
Other processes on this computer can also use the listener. Close the
proxy-enabled shell when done and press Ctrl+C in the client terminal.

## Install the extension

Ferry Downloads routes file links when you click them. It leaves page links
intact. It works with instances that allow downloads without a token,
including those with a server-side host allowlist.

If building from source, run `make extensions` with Node.js, npm and `zip`
installed. Both packages appear in `build/extensions/`.

- **Chrome** — Extract `ferry-chrome.zip`. Open `chrome://extensions`,
  enable **Developer mode**, click **Load unpacked** and select the folder
  containing `manifest.json`.
- **Firefox 140+** — Open `about:debugging#/runtime/this-firefox`, click **Load
  Temporary Add-on** and select `ferry-firefox.zip`.
  Reload the temporary add-on after restarting Firefox.

### Confirm the receiving server

Ferry starts off. Setup opens on installation and when upgrading from a
version before 0.8.0. Your saved address and rules survive the upgrade.
Refresh existing tabs after installing or upgrading. If you closed setup,
open Ferry in the toolbar. The **Off** label and **Enable Ferry** button show
that downloads are still direct.

Check the **Ferry server** address. Official builds suggest the
[public demo](https://ferry.vibelab.tools/). For your own server, enter
an HTTPS origin such as `https://ferry.example.com` without credentials,
a path, a query or a fragment. A server receives the **full download URL**
including query parameters and signed tokens, and can read the file.
Use public files and a server you trust. See the [extension privacy
summary](PRIVACY.md#browser-extension) or open **Privacy policy** in setup.

Click **Enable Ferry** to approve the displayed server and enable automatic
downloads. You can do this directly in the popup. Setup also lets you choose
**Right-click only** before enabling. It confirms when Ferry is on and links
to your download settings.

- **Automatic** sends matching download clicks through Ferry.
  The initial rule covers all domains and the selected file types.
- **Right-click only** keeps ordinary clicks direct. Right-click a link
  and choose **Download with Ferry** to use the proxy for that download.

The toolbar switch controls **On** and **Off**. Switching off stops both
automatic and right-click proxy actions and preserves your rules. To
re-enable, review the server disclosure and use the switch or **Enable Ferry**.
**Change** opens setup to select another server or restore the default.
Closing setup without saving leaves the current settings unchanged.
Using a proxy menu action without approval opens setup. Repeat the
action after approval. **Download directly** remains available.

Under **Proxy downloads from**, choose a mode.

| Mode | Which downloads use Ferry? | Empty list |
| --- | --- | --- |
| **Only listed** | Downloads from listed domains and their subdomains | None |
| **All except listed** (default) | Downloads from every other domain | All matching downloads |

Each mode remembers its own rules. Ferry checks the download destination,
even when the link appears on another site. Changes apply immediately to
open tabs.

| Rule | Matches |
| --- | --- |
| `example.com` | The domain itself and all subdomains |
| `*.example.com` | Subdomains at any depth, excluding `example.com` itself |
| `cdn*.example.com` | Hosts such as `cdn1.example.com` and `cdn-eu.example.com` |
| `example.com/files/*` | HTTP or HTTPS downloads under `/files/` on the exact host |
| `https://*.example.com/releases/*.zip` | ZIP paths under `/releases/` on HTTPS subdomains |

Pasting a URL without a wildcard adds its domain. In a pattern, `*` matches
zero or more characters within the host, path or query, including path
separators. Hosts ignore case. Paths and queries preserve case. A pattern
without a query matches any query string. Fragments do not affect matching.

Both modes respect **File types**. For ZIP files alone, choose **Clear all**
and select **.zip**. Ferry checks ordinary HTTP and HTTPS links, including
links added after page load. It skips blob URLs, script-generated clicks
and events already canceled by the page. A site that handles its own
downloads may require the right-click menu.

### Choose how to open one link

Use a middle click or Ctrl/Command-click to open a matching link in a
background tab. Add Shift to focus it. Links targeting a new tab and
matches inside frames open in a separate tab. Hold **Alt** (**Option**
on macOS) and left-click to go directly to the original destination once.
If your desktop intercepts Alt-click, use the right-click menu.

Right-click an HTTP or HTTPS link and open **Ferry Downloads**. These
actions work even when automatic routing is off or the link falls outside
your domain and file type rules.

| Action | Result |
| --- | --- |
| **Download with Ferry** | Open the link through your selected instance. |
| **Download directly** | Open the original destination without Ferry. |
| **Copy Ferry link** | Copy the link for your selected instance without opening it. |

The two download actions open a new tab. Your browser may display the
file or save it, depending on the response. The commands preserve the
query and fragment and leave your settings unchanged. A copied link may
contain a private download signature.

Both browsers use `contextMenus` for the link actions and `clipboardWrite`
to copy a URL. Ferry does not read the clipboard. The Chrome package also
requests `offscreen` for versions that need a temporary document to copy text.

### Back up or move your settings

1. Open the Ferry popup and click **Import & export settings**.
2. Click **Export settings** to download `ferry-settings.json`. You can use
   the same file in Chrome and Firefox.
3. On the destination browser, click **Import settings** and choose the file.
   Compare the two columns. Expand the rule and file type lists to inspect
   individual entries. Check the Ferry address before sending links there.
4. Click **Replace settings** to apply the backup to open tabs, or **Cancel**
   to keep your current settings. Import replaces both lists, including
   empty ones. After any import, approve the server and choose a mode again.
   Invalid files and unsupported versions leave settings intact.

Version 1 saves the active HTTPS address, automatic routing preference, mode,
both rule lists and file types, including custom extensions. The address
travels with the backup even if the other installation has a different
default. Ferry processes backups up to 10 MiB locally. It excludes Ferry
tokens and browsing history. Keep the file private if your URL patterns
include sensitive query parameters.

## Run locally

For the full development setup, install Make, Node.js with npm, Go 1.26 or
later and `zip`. Use `make install` to prefetch dependencies or run
`make check` directly from a clean checkout.

| Command | What it does |
| --- | --- |
| `make dev` | Starts the local Worker with hot reload. Open the address Wrangler prints. |
| `make local` | Starts the local Worker and Go proxy with a temporary token. Traffic exits from your machine. |
| `make proxy` | Starts the Go client against the deployed Worker selected by `FERRY_ORIGIN`. |
| `make test-client` | Checks both link formats and the mixed proxy against local origins. It verifies full and resumed downloads by size and SHA-256 across redirects, including changed tags, ignored ranges and out-of-bounds requests. |
| `make test-extension` | Tests address confirmation, link routing, manual actions and backup validation. |
| `make check` | Runs integration tests and builds the Worker, native client and both extensions without deploying. |
| `make check-version` | Checks the npm lockfile, extension manifest and Go client against `package.json`. |
| `make set-version VERSION=X.Y.Z` | Updates the shared version in the source files without creating a tag or publishing. |
| `make extensions` | Builds the Chrome and Firefox ZIPs in `build/extensions/`. |
| `make store` | Stages upload ZIPs, reviewer source, screenshots and [listing materials](extension/store/README.md) in `build/store/` from a clean checkout. Does not publish. |
| `make packages` | Builds and tests eight ZIPs, records the source revision and verifies SHA-256 checksums in `build/release/`. Requires a clean Git checkout, `zip`, `unzip` and `shasum`. |
| `make clients` | Builds standalone binaries for macOS, Linux and Windows on amd64 and arm64 in `build/client/`. |

With `make local` running, try
`curl --proxy http://127.0.0.1:18080 -I https://example.com/` in a second
terminal. Press Ctrl+C to stop both processes. Run `make help` for all
commands and see [AGENTS.md](AGENTS.md) for the architecture and focused checks.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Wrangler selects the wrong account | Run `npx wrangler whoami` after dependencies are installed. Set `CLOUDFLARE_ACCOUNT_ID` to the intended account before deployment. |
| Connection refused on localhost | Check the listening port and keep the client running. Only one process can bind the same port. |
| Ferry returns 401 on a download | Send the correct download header or restore anonymous downloads. A destination can also return its own 401. |
| Ferry denies a destination with 403 | Check the hostname and any redirect hosts. Update `FERRY_ALLOWED_HOSTS` and redeploy. For tunnels, check the Worker status in the client log. |
| Ferry reports invalid configuration (503) | Fix blank or malformed host entries and redeploy. Remove the setting entirely to allow all hosts. Replace a blank download token with `make download-secret`. |
| The client reports Worker status 401 or 404 | Check the token for 401. For 404, check the Worker hostname and whether the operator enabled the tunnel. |
| HTTP returns 502 or SOCKS5 reports an unreachable host | Check the client log. [Cloudflare TCP restrictions](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/) can block private addresses and Cloudflare IP ranges even when a download link works. Ferry never retries the destination directly. |
| Extension links use the wrong hostname | Open the popup, choose **Change** and approve the correct HTTPS origin. Refresh tabs opened before the extension was installed or updated. |

## Project resources

- [Changelog](CHANGELOG.md) and [contribution guide](CONTRIBUTING.md)
- [Extension store materials](extension/store/README.md)
- [Privacy and data flow](PRIVACY.md) and [private security reports](SECURITY.md)
- [Code of conduct](CODE_OF_CONDUCT.md)

## License

[Apache License 2.0](LICENSE). See the [original attribution](NOTICE) and
[third-party notices](THIRD_PARTY_NOTICES).
