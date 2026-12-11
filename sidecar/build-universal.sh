#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"

rustup target add aarch64-apple-darwin x86_64-apple-darwin >/dev/null 2>&1 || true

./with-cargo.sh build --release --manifest-path ChronosActivityTracker/Cargo.toml --target aarch64-apple-darwin
./with-cargo.sh build --release --manifest-path ChronosActivityTracker/Cargo.toml --target x86_64-apple-darwin

OUT_DIR="../dist/sidecar"
mkdir -p "$OUT_DIR"

lipo -create \
    -output "$OUT_DIR/ChronosActivityTracker" \
    ChronosActivityTracker/target/aarch64-apple-darwin/release/ChronosActivityTracker \
    ChronosActivityTracker/target/x86_64-apple-darwin/release/ChronosActivityTracker

chmod +x "$OUT_DIR/ChronosActivityTracker"
