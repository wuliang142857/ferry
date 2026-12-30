# Contributing to Ferry

Ferry has three entry points. The Worker serves the homepage and download
links. The browser extension routes matching clicks. The Go client sends
HTTP, HTTPS CONNECT and SOCKS5 traffic through an authenticated tunnel.

## Get started

Use Make, Node.js 22.19 or later with npm, Go 1.26 or later and `zip`.
From the repository root, run the following commands.

```sh
make help
make check
```

The check installs locked npm dependencies if needed and runs local tests
and builds. You do not need a Cloudflare account or production credentials.
For interactive testing use `make dev` for the Worker or `make local` for
a temporary Worker and proxy. Traffic exits from your own machine.

## Choose a focused check

| Change | Before opening a pull request |
| --- | --- |
| Download links or homepage | Run `make test-worker` and `make worker`. Try both URL formats. |
| Local proxy or tunnel | Run `make test-client`. Check the affected protocol on the mixed port. |
| Extension | Run `make test-extension` and `make extensions`. Load each package in a temporary browser profile. |
| Shared behavior or build | Run `make check`. Use `make clients` for cross-platform Go changes. |

For extension changes, use a local page with a ZIP link. Verify that
page links stay unchanged before and after consent. Test automatic and
manual routing, direct bypass and both rule modes. Import settings for
a different server. Routing must pause until the server is approved.
See the [store review checklist](extension/store/README.md).

## Submit a change

1. Search for an existing issue. Describe the user-visible problem and
   the smallest example that shows it. Report vulnerabilities through
   [SECURITY.md](SECURITY.md).
2. Branch from `main`. Keep the change focused and preserve existing
   self-hosted configurations. Use English for project text.
3. Add a regression check when the current tests miss the behavior.
   Document changed commands and keep recurring tasks in the Makefile.
4. Open a pull request with the relevant issue, verification results,
   compatibility notes and any checks you could not run.

Never include tokens, private URLs, production configuration or generated
build output in a patch. Do not deploy from a contribution branch. Review
the [architecture](AGENTS.md) and [code of conduct](CODE_OF_CONDUCT.md).

## Maintainer release checks

A push to `main` or a manual run of **Check and package** rehearses the
build without publishing. Compare its source revision and checksums with
the intended commit. For local packaging use `make packages` from a clean
checkout with `zip`, `unzip` and `shasum` installed. The native smoke test
requires macOS or Linux on amd64 or arm64.

To prepare a release, run `make set-version VERSION=X.Y.Z` with the new
version. This updates `package.json`, `package-lock.json`, the extension
manifest and the Go version constant. Run `make check-version` and commit
the four files with the changelog. The command creates no Git tag.

When publication is approved, push the matching `release/vX.Y.Z` tag to
GitHub. The workflow checks the tag against `package.json`, runs tests,
verifies both packaged extension manifests and the native client's
`--version` output, then publishes the eight ZIPs with checksums and
source metadata. Cloudflare deployment and browser store submission are
separate steps.
