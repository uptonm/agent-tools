#!/bin/bash
set -euo pipefail

if [[ "$(uname -s)" != Darwin || "$(id -u)" == 0 ]]; then
  printf '%s\n' 'Run this as your regular user on the MacBook.' >&2
  exit 1
fi

directory="$HOME/Library/Application Support/Agent Tools/Queue Power"
label="dev.uptonm.agent-tools.queue-power"
job="gui/$(id -u)/$label"
if /bin/launchctl print "$job" >/dev/null 2>&1; then
  /bin/launchctl bootout "$job"
fi
rm -f "$HOME/Library/LaunchAgents/$label.plist" "$directory/connection" "$directory/PowerHelper"
if [[ -d "$directory" ]]; then
  rmdir "$directory" 2>/dev/null || true
fi
printf '%s\n' 'Helper removed. Sign it out in Agent Tools → Machines.'
