#!/bin/sh
# Builds the CLI for every platform into dist/release, with their checksums.
# The same code and the same Bun give the same bytes, so equal checksums mean
# the CLI didn't change.
set -eu

out=dist/release
rm -rf "$out"

build() {
  bun build apps/cli/index.ts --compile --target="$2" --outfile "$out/$1"
}
# "baseline" also runs on processors without AVX2.
build agent-tools-linux-x64 bun-linux-x64-baseline
build agent-tools-linux-arm64 bun-linux-arm64
build agent-tools-darwin-arm64 bun-darwin-arm64

cd "$out"
sha256sum agent-tools-* > SHA256SUMS
cat SHA256SUMS
