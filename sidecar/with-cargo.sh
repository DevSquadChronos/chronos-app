#!/usr/bin/env bash
set -euo pipefail

export PATH="$(dirname "$(rustup which cargo)"):$PATH"

exec cargo "$@"
