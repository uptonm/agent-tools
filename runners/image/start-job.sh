#!/bin/sh
# Takes one job from GitHub, and ends with it. The machine then switches off.
set -eu
case ${1:-} in
  prepare)
    # Room for a job that needs more memory for a moment. It's as root.
    fallocate -l 4G /swap && chmod 0600 /swap && mkswap -q /swap && swapon /swap || :
    chown runner: /run/runner-jit
    ;;
  *)
    ACTIONS_RUNNER_INPUT_JITCONFIG=$(cat /run/runner-jit)
    export ACTIONS_RUNNER_INPUT_JITCONFIG
    exec ./run.sh
    ;;
esac
