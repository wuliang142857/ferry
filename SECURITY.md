# Security policy

## Report a security issue privately

Do not include security findings in public issues, pull requests or build
logs. Use GitHub's [private vulnerability report form](https://github.com/wuliang142857/ferry/security/advisories/new)
or select **Security → Report a vulnerability** in the Ferry repository.

Include the affected component, commit or version, expected behavior,
impact and a minimal example using local test data. Redact tokens, cookies,
signed URLs and personal information. Please give maintainers time to
investigate and prepare a fix before sharing details.

We review reports against the current source and the latest release.
Include the installed version of each affected component, as users may
upgrade them at different times.

## Automated checks

[CodeQL](https://github.com/wuliang142857/ferry/actions/workflows/codeql.yml)
analyzes Go, JavaScript, TypeScript and GitHub Actions on pull requests
to `main`, pushes to `main` and weekly. Its badge shows whether the
workflow completed successfully. A successful scan can still raise alerts.

[OpenSSF Scorecard](https://scorecard.dev/viewer/?uri=github.com/wuliang142857/ferry)
publishes a score for the project's security practices on pushes to `main`
and weekly. Both workflows run only in the upstream Ferry repository.

## Operate your own instance

Use a dedicated hostname without unrelated session cookies. Treat generated
links as sensitive. The operator can see their destination URLs and the
headers sent with them. Use a separate tunnel token and download token.
Keep both out of URLs, shell history, screenshots and issue reports.

If a token becomes public, replace it with `make secret` for the tunnel or
`make download-secret` for downloads in the correct account and environment.
Distribute the replacement privately. Restart affected clients.

See [access controls](README.md#control-access) and [privacy](PRIVACY.md).
