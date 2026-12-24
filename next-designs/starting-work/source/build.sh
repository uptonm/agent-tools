#!/bin/sh
# Builds the pages into $1. Needs `bun install` at the root, or react and react-dom somewhere bun finds them.
set -e
here=$(cd "$(dirname "$0")" && pwd); root=$(cd "$here/../../.." && pwd); out=$1
mkdir -p "$out"
bun build "$here/app.jsx" --outfile "$out/app.js" --minify --define process.env.NODE_ENV='"production"'
cp "$here/app.css" "$here/index.html" "$here/site.html" "$out/"
cp -r "$root/packages/design-kit/built/kit.css" "$root/packages/design-kit/built/fonts" "$root/apps/mcp/public/logos" "$root/apps/mcp/public/mark.svg" "$out/"
