#!/bin/bash
# Takes away the user that install.sh made, with everything in its folder.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

need_root
[[ $# == 0 ]] || fail "It takes no arguments."

if ! account="$(getent passwd "$user")"; then
  rm -f "$record"
  printf '%s\n' "There's no user $user. Nothing was removed."
  exit 0
fi
is_ours "$account" ||
  fail "The user $user wasn't made by install.sh, so it stays. Nothing was changed."
uid="$(< "$record")"

printf '%s\n' \
  "This stops all that $user runs, and deletes $folder for good: its sign-ins," \
  "and all work there that isn't pushed."
printf 'Type %s to go ahead: ' "$user"
read -r answer || answer=""
printf '\n'
[[ "$answer" == "$user" ]] || fail "Nothing was removed."

# What would start it again goes first.
if command -v loginctl > /dev/null; then
  loginctl disable-linger "$user" 2> /dev/null || true
  loginctl terminate-user "$user" 2> /dev/null || true
fi
if command -v crontab > /dev/null; then
  crontab -r -u "$user" 2> /dev/null || true
fi
# userdel refuses while anything of its runs, and a stopped program takes a moment.
for _ in 1 2 3 4 5; do
  pkill -KILL -u "$uid" || break
  sleep 1
done
said="$(userdel --remove "$user" 2>&1)" || fail "$said"
# It also warns that there's no mail spool, and this user never had one.
sed '/ mail spool .* not found$/d; /^$/d' <<< "$said" >&2
rm -f "$record"

printf '%s\n' \
  "Removed. Now end what it signed in to: Disconnect its agent in Agent Tools," \
  "and sign it out wherever else you signed it in."
