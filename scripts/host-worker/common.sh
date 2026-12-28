# What install.sh and remove.sh share. Both run as root, so this takes nothing
# from the caller: no arguments and no settings from the environment.

export LC_ALL=C
shopt -s inherit_errexit
umask 077

user=claude-worker
folder=/home/claude-worker
# Which user install.sh made, so that no other one is ever taken over or deleted.
record=/etc/agent-tools/host-worker

fail() {
  printf '%s\n' "$1" >&2
  exit 1
}

need_root() {
  [[ "$(uname -s)" == Linux && "$(id -u)" == 0 ]] ||
    fail "Run this with sudo on the Linux machine that the worker is for."
}

# Whether the account, a line of passwd, is the one that install.sh made.
is_ours() {
  local uid home
  IFS=: read -r _ _ uid _ _ home _ <<< "$1"
  [[ -f "$record" && "$(< "$record")" == "$uid" && "$home" == "$folder" ]]
}
