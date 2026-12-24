#!/bin/sh
# Builds the prototype into a folder, from the kit and logos of this repo.
#   ./build.sh <folder>
set -eu
here=$(cd "$(dirname "$0")" && pwd)
repo=$(cd "$here/../../.." && pwd)
out=${1:?Say where to build: ./build.sh <folder>}
mkdir -p "$out/logos"
# The kit and React are the app's own.
NODE_PATH="$repo/apps/mcp/node_modules" bun build "$here/app.jsx" --outfile "$out/app.js" --minify --define 'process.env.NODE_ENV="production"'
cp "$here/app.css" "$here/index.html" "$out/"
cp "$repo/packages/design-kit/built/kit.css" "$out/"
cp -r "$repo/packages/design-kit/built/fonts" "$out/"
cp "$repo"/apps/mcp/public/logos/*.svg "$out/logos/"
