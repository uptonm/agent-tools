#!/usr/bin/env bash
set -euo pipefail
last=$(gh release list --exclude-drafts --limit 1 --json tagName --jq '.[].tagName')
number=${last#v}
if [ -n "$last" ]; then
  gh release download "$last" --pattern SHA256SUMS --dir last
fi
bun run build:release "${number:-0}"
if cmp dist/release/SHA256SUMS last/SHA256SUMS; then
  echo "Same as $last."
  echo "changed=false" >> "$GITHUB_OUTPUT"
else
  number=$((number + 1))
  bun run build:release "$number"
  echo "changed=true" >> "$GITHUB_OUTPUT"
  echo "next=v$number" >> "$GITHUB_OUTPUT"
fi
test "$(dist/release/agent-tools-linux-x64 version | head -n 1)" = "v$number"
