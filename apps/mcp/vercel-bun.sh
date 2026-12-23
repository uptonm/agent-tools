#!/bin/sh
# Vercel's build machine brings its own Bun. This runs the one the repo pins.
exec bunx "$(node -p 'require("../../package.json").packageManager')" "$@"
