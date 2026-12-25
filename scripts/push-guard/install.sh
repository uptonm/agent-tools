#!/bin/sh
# install.sh: from now on, git refuses a push to the main branch on this machine, for whoever runs this.
# install.sh --remove: takes that back.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
to=${XDG_DATA_HOME:-$HOME/.local/share}/push-guard
now=$(git config --global core.hooksPath || true)

if [ -n "$now" ] && [ "$now" != "$to" ]; then
  echo "Git already takes its hooks from $now here, so nothing was changed. Look at what that is first." >&2
  exit 1
fi

if [ "${1:-}" = --remove ]; then
  [ -z "$now" ] || git config --global --unset core.hooksPath
  rm -rf "$to"
  echo "Git uses each repo's own hooks again."
  exit
fi

mkdir -p "$to"
cp "$here/hook.sh" "$to/hook.sh"
chmod 755 "$to/hook.sh"
# All of git's hooks, or a repo's own ones wouldn't run any more. Left out are
# push-to-checkout, because git behaves differently as soon as it's there, and
# fsmonitor-watchman, which has a setting of its own.
for name in applypatch-msg pre-applypatch post-applypatch pre-commit \
  pre-merge-commit prepare-commit-msg commit-msg post-commit pre-rebase \
  post-checkout post-merge pre-push pre-receive update proc-receive \
  post-receive post-update reference-transaction pre-auto-gc post-rewrite \
  sendemail-validate p4-changelist p4-prepare-changelist p4-post-changelist \
  p4-pre-submit post-index-change; do
  ln -sf hook.sh "$to/$name"
done
git config --global core.hooksPath "$to"
echo "Git refuses a push to the main branch here now, in every repo."
