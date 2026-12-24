#!/bin/sh
# Builds release number $1 of the CLI, for every platform, into dist/release,
# with their checksums. The same number, code and Bun give the same bytes. So if
# building the last release's number again gives other checksums, the CLI changed.
set -eu
number=$1

out=dist/release
rm -rf "$out"

build() {
  sh apps/cli/build.sh --target="$2" --define "RELEASE=$number" --outfile "$out/$1"
}
# "baseline" also runs on processors without AVX2.
build agent-tools-linux-x64 bun-linux-x64-baseline
build agent-tools-linux-arm64 bun-linux-arm64
build agent-tools-darwin-arm64 bun-darwin-arm64

cd "$out"
sha256sum agent-tools-* > SHA256SUMS
cat SHA256SUMS
