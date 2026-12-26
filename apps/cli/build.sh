#!/bin/sh
# Builds the CLI. Takes `bun build` flags: --outfile, --target.
set -eu
bun scripts/generate.ts --registry-only
code_id=$(bun apps/cli/serve/print-code-id.ts)
# Without the two --no flags, the CLI would run code that a bunfig.toml in the
# current folder names, and take settings from a .env there. The folder may be a
# stranger's repository, and the user may be root.
exec bun build apps/cli/index.ts --compile \
  --no-compile-autoload-bunfig --no-compile-autoload-dotenv \
  --define "SERVE_CODE_ID='$code_id'" "$@"
