# Ferry development guidelines

## Language

- Write all project text in English unless the user explicitly requests another
  language. This includes code comments, documentation, user-facing text, logs,
  error messages, commit messages, issues, and merge requests.
- Use Chinese by default when replying to the user in chat.

## Architecture

`wrangler.toml` points all deployments at `worker/src/index.ts`. Keep the
default deployment independent of the maintainers' account and domain. Use
the current browser origin for homepage links. Keep the two request paths
separate.

### Download links and access controls

- The homepage in `worker/src/index.html` and the Chrome and Firefox
  extensions in `extension/` generate links without the Go client or a token.
- Keep the homepage, guide, privacy policy and discovery files in `worker/src/pages.ts`
  public. Serve the homepage for GET and HEAD with no query or only UTM
  parameters. Keep canonical links and the sitemap on the request origin.
  Exclude proxied files from indexing with `X-Robots-Tag: noindex`.
- Keep downloads public by default. When
  `FERRY_DOWNLOAD_TOKEN` is set, require `X-Ferry-Download-Token` on actual
  downloads. Always remove this header before forwarding. Preserve upstream
  `Authorization`. Keep secrets out of URLs, logs and browser packages.
- Use `worker/src/access.ts` for both paths. Enforce `FERRY_ALLOWED_HOSTS`
  before forwarding, following each redirect or opening a tunnel socket.
  An absent list allows all hosts. An empty or malformed list blocks access.
  Answer browser preflights locally and enforce the host policy on them.
- Keep both `/<absolute-url>` and `/?q=<encoded-url>` working. Only the root
  form owns `q`. Preserve the upstream query encoding in the path form.
- Allow `Range` and `If-Range` in browser preflights and preserve them across
  allowed redirects. Stream the origin's response with its status and range
  metadata. Keep a full `200` distinct from a partial `206` and an unsatisfiable
  `416`. Never invent a validator for a response that lacks one.
- Apply the same cross-origin header allowlist with and without a host
  policy. Isolate upstream responses from the Ferry origin. Keep the
  homepage and authenticated tunnel outside the download sandbox.
- Keep URL forwarding through `fetch()` in `worker/src/proxy.ts` and CORS
  handling in `worker/src/cors.ts`. Route `/tunnel` before either handler.

### Authenticated forward proxy

- `client/listener.go` detects HTTP, HTTPS CONNECT and SOCKS5 on one
  loopback port per process (default `127.0.0.1:18080`). Keep all protocols
  enabled. Inspect each connection independently and preserve buffered data.
  `client/socks.go` supports TCP CONNECT only. Send domain names to the Worker
  without resolving them locally. Dial the Worker directly so proxy environment
  variables cannot create a loop.
- The client opens a binary WebSocket to `/tunnel` with a bearer token and
  `X-Ferry-Target` set to `host:port`. In `worker/src/tunnel.ts`, authenticate
  before opening TCP and wait for the connection before accepting the upgrade.
  Keep TLS between the calling application and the destination.
- If the Worker cannot open the tunnel, return HTTP 502 or a SOCKS5 failure
  reply. Never retry the destination directly. Worker TCP restrictions can
  block a destination even when its public download link works.
- Keep the tunnel disabled when the Worker lacks `FERRY_TOKEN`. The client
  reads `FERRY_TOKEN` first and may use `~/.config/ferry/token` only for the
  default Worker. Never log, commit or bundle the token.

## Makefile rules

Run Make from the repository root. Start with `make` or `make help`. Use the
existing target whenever it covers the task. Add recurring commands to the
root `Makefile` as phony targets with a `##` help description and update
`README.md` in the same change.

- Use `make install` for a fresh checkout. Use npm and `package-lock.json`
  at the root and Go modules in `client/`. Do not introduce another JS lockfile.
- Use `make dev` for the Worker alone. Use `make local` for both components
  with a temporary token. Traffic exits from the development machine.
  `make proxy` starts the local client against the **deployed** Worker.
  `FERRY_PORT` sets the shared port for both commands (binary flag `-port`).
  `FERRY_ORIGIN` selects the client endpoint and the packaged extension default.
  Both default to the maintainers' instance. Keep the saved popup override
  independent of download rules and restore the packaged default on reset.
  Require consent for the exact HTTPS origin before routing clicks or
  generating proxy links. Never modify page links. Recheck approval in
  the background and clear it on every settings import. Package the same
  extension privacy policy that the Worker serves at `/privacy/`.
- Use `make types` to regenerate Worker declarations or `make typecheck` to
  regenerate and check them. Never edit or commit `worker/worker-configuration.d.ts`
  or generated files under `build/`. Use `make clean` to remove them.
- Keep deployment and secret commands separate from install, development,
  tests and builds. Run each only with authorization for that production
  change. `make deploy` publishes the Worker and its embedded homepage.
  Update installed clients and extensions separately.
  `make secret` sets the tunnel token. `make download-secret` sets the
  download token. `make remove-download-secret` restores anonymous downloads
  for allowed hosts.
  A fresh checkout must support `make deploy` with only
  Make, Node.js and npm. Keep the lockfile usable outside the company network.
- The default target for deployment and secret commands is the user's
  `ferry-worker`. Only use `FERRY_ENV=maintainer` for the existing `ferry`
  Worker on `ferry.vibelab.tools`. Verify the Cloudflare account first.
  `FERRY_ORIGIN` does not select a deployment environment.

## Distribution

- Use the root `package.json` version for every component. Run
  `make set-version VERSION=X.Y.Z` to update it along with `package-lock.json`,
  `extension/manifest.json` and `client/version.go`. Commit these files together.
  Run `make check-version` to catch drift. Keep the settings backup schema
  version independent of the release version.
- `make packages` builds and verifies the six clients and two extension
  archives without publishing. Run it from a clean Git checkout. Include
  the shared version, source revision, notices and checksums.
- GitHub Actions checks pull requests and rehearses packaging on main.
  A matching `release/vX.Y.Z` tag can publish a GitHub Release. Keep tag
  creation, Worker deployment, store submission and making the repository
  public separate decisions.

## Verification

| Change | Check |
| --- | --- |
| Homepage, URL forwarding or CORS | `make test-worker` and `make worker` |
| Download resumption | `make test-worker` checks preflights and redirect headers. `make test-client` verifies byte counts and SHA-256 through both URL formats and the mixed port. |
| Access controls | `make check`. Keep the compatibility date in `worker/test/wrangler.toml` aligned with `wrangler.toml`. Tests use isolated bindings. |
| Go client or tunnel protocol | `make test-client` to exercise HTTP, HTTPS, SOCKS5 and interrupted downloads through a local Worker. Plain `go test` skips these integration tests without the launcher. |
| Browser extensions | `make test-extension` covers routing and consent. `make extensions` packages both browsers. Verify changed browser behavior separately. |
| Client portability | `make clients` cross-compiles macOS, Linux and Windows for amd64 and arm64. |
| Shared routing, build workflow or pre-deployment checks | `make check` runs `make test` and `make build` locally. |

`make build` combines the Worker dry run (`make worker`), the native client
(`make client`) and extension packaging. It excludes cross-compilation.
For documentation-only command changes, compare `make help` and `make -n <target>`
with the documented behavior.
