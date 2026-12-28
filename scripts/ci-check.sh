# Keep the original output and status even if the summary can't be written.
set -eo pipefail
log=$(mktemp)
trap 'rm -f -- "$log"' EXIT
"$@" 2>&1 | tee "$log" || {
  status=$?
  bun scripts/ci-failures.ts "$log" >> "$GITHUB_STEP_SUMMARY" || true
  exit "$status"
}
