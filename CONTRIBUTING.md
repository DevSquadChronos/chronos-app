# Contributing

Thanks for helping with Chronos. This guide covers the desktop app (`chronos-app`). The admin portal and API live in `dtt-admin` and have their own guide.

## Setup

Follow the [README](README.md): it lists the requirements (Node 24, pnpm 11, Xcode Command Line Tools for macOS builds) and the setup steps. Point `DTT_ADMIN_API_URL` in `.env` at a running `dtt-admin`.

## Branches

- **While Chronos is in beta (`0.x`)**, `main` is the only long-lived branch. Branch off `main` and open your pull request against `main`.
- **From `1.0.0` on**, each major version gets its own branch (`1.x`, `2.x`, ...). The current major is the default branch and receives pull requests. Older majors only take fixes: open the fix against that major's branch.

Name your branch after what it does, for example `fix/timer-resume` or `feature/idle-reminder`.

## Pull requests

- Keep a pull request to one change, and fill in the template.
- Reference the issue it closes (`Closes #123`).
- Add or update tests for any behavior change.
- Every user-facing text ships in English, Portuguese and Spanish.
- CI must pass before merging.

Run the same checks as CI before you push:

```sh
pnpm exec prettier . --check
pnpm lint:check
pnpm typecheck
pnpm test
pnpm build
```

Fix formatting with `pnpm format` and lint issues with `pnpm lint`.

## Releases

A release is a `vX.Y.Z` tag ([Semantic Versioning](https://semver.org)) with a GitHub Release whose notes list the merged pull requests. Installed apps update from this repository's Releases.

1. Open **Actions → Release → Run workflow** on the release branch (`main` during beta).
2. Enter the version without the `v` (for example `0.2.0`, or `0.2.0-beta.1` for a pre-release).

The workflow refuses an invalid version or a tag that already exists, sets `version` in `package.json`, commits it, and creates the tag and the GitHub Release. While in beta, a fix bumps the patch (`0.1.1`) and new features bump the minor (`0.2.0`).

## Security

Do not report vulnerabilities in issues or pull requests. See [SECURITY.md](SECURITY.md).
