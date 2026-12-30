# Security policy

## Report a security issue privately

Do not include security findings in public issues, pull requests or build
logs. Use **Security → Report a vulnerability** on the
[Ferry repository](https://github.com/wuliang142857/ferry/security) when
available. While the repository is private, contact the owner through your
existing private collaboration channel. If you have no private channel,
request one from a maintainer without disclosing the finding.

Include the affected component, commit or version, expected behavior,
impact and a minimal example using local test data. Redact tokens, cookies,
signed URLs and personal information. Please give maintainers time to
investigate and prepare a fix before sharing details.

We review reports against the current source and the latest release.
Identify the extension version separately from the Worker and client.

## Operate your own instance

Use a dedicated hostname without unrelated session cookies. Treat generated
links as sensitive. The operator can see their destination URLs and the
headers sent with them. Use a separate tunnel token and download token.
Keep both out of URLs, shell history, screenshots and issue reports.

If a token becomes public, replace it with `make secret` for the tunnel or
`make download-secret` for downloads in the correct account and environment.
Distribute the replacement privately. Restart affected clients.

See [access controls](README.md#control-access) and [privacy](PRIVACY.md).
