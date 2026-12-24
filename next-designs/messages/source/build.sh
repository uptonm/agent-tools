#!/bin/sh
# Builds the drawings in a folder of their own and takes the pictures.
# sh build.sh <an empty folder> <path to chrome-headless-shell>
# ONLY=list,stuck takes only those. Set LD_LIBRARY_PATH and FONTCONFIG_FILE when the machine has no browser libraries or fonts.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../.." && pwd)
work=$1
mkdir -p "$work/kit" "$work/logos"
cp "$here"/app.jsx "$here"/app.css "$here"/shoot.mjs "$here"/index.html "$work"
cp -r "$repo"/packages/design-kit/built/. "$work/kit"
cp "$repo"/apps/mcp/public/logos/*.svg "$work/logos"
cp "$repo"/apps/mcp/design/base.css "$repo"/apps/mcp/app/untrusted.css "$work"
cp "$repo"/apps/mcp/public/icon-192.png "$work/app-icon.png"
printf '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill-rule="evenodd"><path d="%s"/></svg>' "$(sed -n '/^const SMALL/,$p' "$repo/apps/mcp/design/mark.tsx" | sed -n 's/^ *"\(.*\)";$/\1/p')" > "$work/mark-16.svg"
cd "$work"
[ -f package.json ] || echo '{"private":true,"type":"module"}' > package.json
[ -d node_modules/playwright-core ] || bun add react@19.3.1 react-dom@19.3.1 playwright-core
bun build app.jsx --outfile=app.js --define 'process.env.NODE_ENV="production"' > /dev/null
flock /tmp/agent-tools-heavy.lock systemd-run --user --scope -q -p MemoryMax=1500M timeout 100 node shoot.mjs "$here/../screens" "$2"
