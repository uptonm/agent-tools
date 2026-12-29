#!/usr/bin/env bash
set -o pipefail

build_log=$(mktemp) || exit 1
trap 'rm -f -- "$build_log"' EXIT

# Keep Next's output visible and check both forms of the Turbopack warning.
status=0
next build 2>&1 | tee "$build_log" || status=$?
if grep -qiE 'tracing of the whole project|whole project was traced unintentionally' "$build_log"; then
  echo "Turbopack traced the whole project. Fix the file access shown above." >&2
  exit 1
fi
exit "$status"
