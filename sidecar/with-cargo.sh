#!/usr/bin/env bash
set -euo pipefail

# Homebrew's rustup doesn't populate ~/.cargo/bin with cargo/rustc shims like
# the official installer does, so `rustup run` alone isn't enough — cargo
# shells out to a bare `rustc` by name and fails to find it. Resolve the
# active toolchain's real bin dir and put it on PATH explicitly.
export PATH="$(dirname "$(rustup which cargo)"):$PATH"

exec cargo "$@"
