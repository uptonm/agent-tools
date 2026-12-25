#!/bin/sh
# Refuses a push to the main branch, in every repo on this machine.
#
# Git runs this in place of a repo's own hooks, because core.hooksPath points
# here for the whole machine. So it's there under the name of each hook, and
# hands over to the repo's own one if that has it. It stops a mistake, and
# nobody who wants around it.

name=${0##*/}
own=$(git rev-parse --git-common-dir)/hooks/$name

if [ "$name" != pre-push ]; then
  [ -x "$own" ] || exit 0
  exec "$own" "$@"
fi

# Git says here what goes where, one branch on a line. The own hook reads it too.
pushes=$(cat)
main=$(git symbolic-ref -q --short "refs/remotes/$1/HEAD" 2>/dev/null)
main=${main#"$1"/}

printf '%s\n' "$pushes" | while read -r _ _ to there; do
  case $to in
    refs/heads/main | refs/heads/master | "refs/heads/$main") ;;
    *) continue ;;
  esac
  # Only zeros mean that the branch isn't there yet, as in a new repo.
  case $there in
    *[!0]*)
      echo "This machine doesn't push to ${to#refs/heads/}. Push a branch of your own and open a pull request." >&2
      exit 1
      ;;
  esac
done || exit 1

[ -x "$own" ] || exit 0
[ -z "$pushes" ] || pushes="$pushes
"
printf '%s' "$pushes" | "$own" "$@"
