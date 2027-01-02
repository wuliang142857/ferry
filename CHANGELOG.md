# Changelog

Releases through v0.5.0 predate the GitHub source snapshot and used
separate client and extension versions.

## 0.8.2

- Enable Ferry directly from the popup and show an explicit On/Off switch.
- Keep automatic and right-click download modes separate from the power switch.
- Simplify setup to one enable action with a success screen and a link to settings.
- Preserve download rules when Ferry is switched off.

## 0.8.1

- Limit the Firefox store listing to desktop Firefox 140 and later.
  The previous manifest also declared support for Android.

## 0.8.0

- Route matching clicks without changing page links. Keep middle clicks,
  new tabs, direct bypass and manual link actions.
- Choose automatic routing, right-click only or off in setup. Upgrades
  preserve rules and server settings but require fresh approval. Imports
  also pause routing until you approve the server again.
- Require Firefox 140 or newer on desktop for built-in data consent.
- Include the extension privacy policy offline and serve it at `/privacy/`.

## 0.7.0

- Download Chrome and Firefox extensions and Go clients for macOS,
  Windows and Linux from the homepage. Use the GitHub link to view the source.
- Keep HTTP uploads intact when the destination starts responding early.
- Use one version for the release tag, npm package, browser extensions
  and Go client. Run `ferry --version` to check the installed client.
- Run CodeQL and OpenSSF Scorecard on GitHub and show live checks and
  a link to the public demo in the README.
- Filter credentials on cross-origin redirects with or without a host
  allowlist. Unrestricted downloads now share the ten-redirect limit.
- Isolate download responses from the homepage. HTML, XML and SVG download
  as attachments. Upstream cookies and site controls are removed.
- Ferry Downloads 0.7.0 requires approval of the receiving server, including
  on upgrade. Saved rules survive. Changing servers pauses proxy actions.
- Run checks from a fresh checkout and build versioned client and extension
  archives with source metadata, notices and SHA-256 checksums.

## 0.5.0

- Serve HTTP, HTTPS CONNECT and SOCKS5 TCP CONNECT on one loopback port.
- Allow cross-origin range preflights and verify interrupted downloads.
- Ferry Downloads 0.6.0 adds one-time link actions and portable backups.

## 0.4.0

- Support independent self-hosted instances, optional download tokens
  and destination allowlists.
- Let users change the extension server and choose include or exclude
  rules with wildcard support.

## 0.3.0

- Add the Go client and authenticated WebSocket tunnel for HTTP and HTTPS.
- Include Chrome and Firefox downloads, npm dependencies and a Makefile.

## 0.2.0

- Build copyable download links in the browser and preserve URL queries
  and fragments. Move the maintainers' instance to its current hostname.

## 0.1.0

- Migrate to an ES module Worker with local integration checks.
- Stream request bodies, preserve query strings and handle CORS and
  upstream failures. Omit URLs from application logs.
