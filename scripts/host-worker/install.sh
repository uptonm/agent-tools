#!/bin/bash
# Makes a user for an agent that works on this machine without sudo, and makes
# sure that it can't become root or get at anyone's sign-ins. Run it again at
# any time to check that once more. See docs/setup.md.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/common.sh"

need_root
[[ $# == 0 ]] || fail "It takes no arguments."

# Whoever may write to one of these can become root through it.
root_sockets=(
  /run/docker.sock
  /run/containerd/containerd.sock
  /run/podman/podman.sock
  /var/lib/lxd/unix.socket
  /var/snap/lxd/common/lxd/unix.socket
  /var/lib/incus/unix.socket
)

as_worker() {
  runuser -u "$user" -- "$@" < /dev/null
}

# One line for each way past its walls, and nothing when there's none.
ways_out() {
  local groups allowed accounts socket name uid home file

  # A group can open logs, disks, Docker or sudo. It gets its own and no other.
  groups="$(id -nG "$user")"
  [[ "$groups" == "$user" ]] ||
    echo "It's in other groups than its own: $groups. Take it out with: gpasswd -d $user GROUP"

  if command -v sudo > /dev/null; then
    allowed="$(sudo -l -U "$user" 2>&1 || true)"
    [[ "$allowed" == *"is not allowed to run sudo"* ]] ||
      echo "sudo lets it run something. See: sudo -l -U $user"
  fi

  for socket in "${root_sockets[@]}"; do
    if [[ -S "$socket" ]] && as_worker test -w "$socket"; then
      echo "It can write to $socket, which is as much as root."
    fi
  done

  accounts="$(getent passwd)"
  while IFS=: read -r name _ uid _ _ home _; do
    [[ "$name" != "$user" && -d "$home" && "$home" != / ]] || continue
    # People's homes and root's. A system account's folder is often open on purpose.
    if ((uid == 0 || (uid >= 1000 && uid < 65534))) && as_worker test -x "$home"; then
      echo "It can get into $name's home folder. Close it with: chmod 750 $home"
    fi
    # Agent Tools' sign-ins, in any account's folder: Home Connection has one too.
    for file in "$home"/.config/agent-tools/login.json "$home"/.config/agent-tools/agents/*.json; do
      if [[ -f "$file" ]] && as_worker test -r "$file"; then
        echo "It can read a sign-in. Close it with: chmod 600 $file"
      fi
    done
  done <<< "$accounts"
}

made=false
finished=false
# A new user with a way out is no worker, so it doesn't stay.
undo() {
  if [[ $made == true && $finished == false ]]; then
    if userdel --remove "$user" > /dev/null 2>&1; then
      rm -f "$record"
      printf '%s\n' "Took the user $user away again, so nothing is left half made." >&2
    else
      printf '%s\n' "Couldn't take the user $user away again. Run remove.sh." >&2
    fi
  fi
}
trap undo EXIT

if account="$(getent passwd "$user")"; then
  is_ours "$account" ||
    fail "There's a user $user already, and this didn't make it. Nothing was changed."
else
  [[ ! -e "$folder" ]] || fail "$folder is there already. Nothing was changed."
  # No password, so nobody signs in as it from outside, and no group but its own.
  useradd --create-home --home-dir "$folder" --shell /bin/bash --user-group \
    --comment "Agent Tools worker" "$user"
  made=true
  [[ -d "${record%/*}" ]] || mkdir -m 755 "${record%/*}"
  id -u "$user" > "$record"
fi
chmod 700 "$folder"

# Each look past a wall fails when it can't run as the worker, which would read
# as a wall that holds.
as_worker true || fail "Couldn't run anything as $user, so its walls weren't checked."

found="$(ways_out)"
if [[ -n "$found" ]]; then
  printf '%s\n' "$user can get past its walls:" "$found" \
    "Put that right, and run this again." >&2
  exit 1
fi
finished=true

printf '%s\n' \
  "$user has no sudo and no group but its own, and can't get into anyone's home folder." \
  "Next, sign it in. The steps are in docs/setup.md, under \"A worker without sudo\"."
