# Ferry Downloads store submission

Prepare desktop submissions for Chrome Web Store and Firefox Add-ons.
Run `make store` from a clean checkout. It writes the two upload ZIPs,
reviewer source, icon, listing text and artwork to `build/store/`.
It does not publish anything.

## Store listing

**Name** — Ferry Downloads

**Summary** — Route file links you click through a trusted Ferry server. Choose automatic rules or use the right-click menu.

### Description

Download public files through a Ferry server you trust. Use your own
Cloudflare Worker or the public instance at ferry.vibelab.tools. No account
or desktop app is required.

Ferry starts off. Choose automatic routing or right-click access only.
When you use Ferry, the server receives the full download URL, including
query parameters and signed tokens, and can read the file. Use public links.
Keep private and one-time URLs out of shared servers.

- Route clicks by file type, domain or URL pattern. Start with ZIP files
  from one site, or exclude specific destinations.
- Right-click a link to download through Ferry, open the original directly
  or copy a Ferry link. Alt-click (Option-click on Mac) skips routing once.
- Change servers, revoke access or export your rules from the toolbar.

Ferry checks links locally on HTTP and HTTPS pages, including frames.
It leaves the original links intact. It does not configure a system proxy.
Script-driven downloads and sites that require login may not work.

### Listing fields

| Field | Value |
| --- | --- |
| Category | Developer tools (Chrome) or Download Management (Firefox) |
| Homepage | https://github.com/wuliang142857/ferry |
| Support | https://github.com/wuliang142857/ferry/issues |
| Privacy policy | https://ferry.vibelab.tools/privacy/ |
| License | Apache-2.0 |
| Single purpose | Route user-selected download links through a user-approved HTTPS Ferry server. |

### Permissions and data disclosures

- **HTTP and HTTPS content scripts, including frames.** A download can
  appear on any site and point to a different host. Check the activated
  link and its download filename locally against user rules. Skip the
  packaged server. The extension neither scans nor modifies page links.
- **storage.** Keep rules, file types, server choice and consent on this device.
- **contextMenus.** Offer download, direct access and copy actions on links.
- **clipboardWrite.** Write a URL only on an explicit copy request.
- **offscreen (Chrome only).** Use a bundled document for the copy action
  when the background worker cannot write the clipboard directly.
- **Remote code.** All executable code is packaged. The server fetches files.
- **Data.** Disclose browsing activity and website content, including URLs,
  link information and potentially sensitive query parameters. Review the
  store's authentication information category for signed access tokens.
  The server sees normal request metadata including the IP address.
  No click history, analytics feed or ad identifiers are sent. Firefox
  declares `browsingActivity` and `websiteContent` as required.
  Check the live form against the [privacy policy](https://ferry.vibelab.tools/privacy/).
  Do not declare that no data leaves the browser.

## Reviewer instructions

No credentials are required. Use only a public file. A sample is the Chrome
ZIP on the [Ferry v0.7.0 release](https://github.com/wuliang142857/ferry/releases/tag/release/v0.7.0).
Open the release in a fresh tab after installing the extension.

1. Leave Ferry off. Ordinary clicks remain direct. An unapproved
   **Download with Ferry** action opens setup without forwarding the link.
2. Select **Right-click only** with the suggested HTTPS server, then **Enable Ferry**.
   Ordinary clicks stay direct. Use **Copy Ferry link** and paste into a
   text editor to see the server prefix. Use **Download with Ferry** to
   request the file through that server.
3. Select **Automatic** in the popup. Select **Only listed**. Without any entries
   the download stays direct. Add `github.com` and select ZIP. Verify the
   request starts at the configured Ferry server. Copy the original address
   using the browser's own link action to confirm the page link is intact.
4. Switch to **All except listed**, add `github.com` to that list and check
   the download goes directly. Remove the exclusion and try Alt-click.
5. Turn off Ferry or import settings. A new proxy action should prompt for
   approval. The setup page links to an offline copy of the privacy policy.

## Rebuild from source

Extract `review-source.zip`. In its root, with Node.js 22.19 or later,
npm, Make and zip installed, run the following command.

```sh
make extensions FERRY_ORIGIN=https://ferry.vibelab.tools
```

No dependency installation or network connection is needed. The build
selects browser files, sets the HTTPS default, packages the privacy notice
and generates the Firefox manifest. Compare the extracted files in
`build/extensions/ferry-chrome/` and `build/extensions/ferry-firefox/`
with the corresponding upload archives. ZIP timestamps may differ.

## Publication checks

- Confirm the matching release assets exist before deploying the Worker.
  Verify the public policy URL after deployment and before submission.
- Upload only `ferry-chrome.zip` or `ferry-firefox.zip` as the extension.
  Select desktop Firefox only. Declaring `gecko_android` in the manifest
  would lock the Android option on. If Mozilla requests source files,
  provide `review-source.zip` separately.
- Use `128.png` for the icon and `tile.png` for the Chrome small promo tile.
  Use the matching browser's setup and rules screenshots.
- Use the publisher's verified contact in the dashboard. Confirm the
  operator's actual data practices and disclosures before certification.
  Store submission and publication require separate approval.
