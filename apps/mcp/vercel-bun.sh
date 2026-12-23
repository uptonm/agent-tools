#!/bin/sh
# Vercel's build machine brings its own Bun. This runs the one the repo pins.
# With npx, because bunx can't fetch another Bun there.
exec npx --yes "$(node -p 'require("../../package.json").packageManager')" "$@"
