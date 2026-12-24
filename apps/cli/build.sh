#!/bin/sh
# Builds the CLI. Takes `bun build` flags: --outfile, --target.
set -eu
code_id=$(bun apps/cli/serve/print-code-id.ts)
exec bun build apps/cli/index.ts --compile --define "SERVE_CODE_ID='$code_id'" "$@"
