#!/bin/bash
set -euo pipefail
umask 077

if [[ "$(uname -s)" != Darwin || "$(id -u)" == 0 ]]; then
  printf '%s\n' 'Run this as your regular user on the MacBook.' >&2
  exit 1
fi
if [[ $# != 1 || ! "$1" =~ ^https://[a-zA-Z0-9.-]+(:[0-9]+)?/?$ ]]; then
  printf '%s\n' 'Pass the HTTPS address of your Agent Tools site.' >&2
  exit 1
fi

site="${1%/}"
source_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
directory="$HOME/Library/Application Support/Agent Tools/Queue Power"
label="dev.uptonm.agent-tools.queue-power"
job="gui/$(id -u)/$label"
plist="$HOME/Library/LaunchAgents/$label.plist"
config="$directory/connection"
mkdir -p "$directory" "$(dirname "$plist")"
chmod 700 "$directory"

if [[ -f "$config" ]]; then
  {
    IFS= read -r saved_site
    IFS= read -r token
  } < "$config"
  if [[ "$saved_site" != "$site" || ! "$token" =~ ^atp_[0-9a-f]{64}$ ]]; then
    printf '%s\n' 'Run the uninstaller before changing the helper’s site.' >&2
    exit 1
  fi
else
  token="atp_$(/usr/bin/openssl rand -hex 32)"
  printf '%s\n' "$site" "$token" > "$config"
fi
chmod 600 "$config"

stage="$(mktemp -d "$directory/install.XXXXXX")"
trap 'rm -f "$stage/PowerHelper" "$stage/job.plist"; rmdir "$stage"' EXIT
/usr/bin/xcrun swiftc -parse-as-library -O \
  -framework AppKit -framework IOKit "$source_dir/PowerHelper.swift" \
  -o "$stage/PowerHelper"
/usr/bin/plutil -create xml1 "$stage/job.plist"
/usr/bin/plutil -insert Label -string "$label" "$stage/job.plist"
/usr/bin/plutil -insert ProgramArguments -array "$stage/job.plist"
/usr/bin/plutil -insert ProgramArguments.0 -string "$directory/PowerHelper" "$stage/job.plist"
/usr/bin/plutil -insert ProgramArguments.1 -string "$config" "$stage/job.plist"
/usr/bin/plutil -insert KeepAlive -bool YES "$stage/job.plist"
if /bin/launchctl print "$job" >/dev/null 2>&1; then
  /bin/launchctl bootout "$job"
fi
mv "$stage/PowerHelper" "$directory/PowerHelper"
mv "$stage/job.plist" "$plist"
/bin/launchctl bootstrap "gui/$(id -u)" "$plist"

printf '%s\n' 'Pairing code for this MacBook in Agent Tools → Machines:'
printf '%s' "$token" | /usr/bin/shasum -a 256 | /usr/bin/cut -d ' ' -f 1
