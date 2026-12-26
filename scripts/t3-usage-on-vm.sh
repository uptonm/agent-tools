#!/bin/bash
set -euo pipefail

# The systemd unit supplies the executable and any local base directory.
t3=$1
shift
report=$("$t3" usage limits "$@" </dev/null)

# This is the only output sent to the socket. Use an ordinal from a reserved
# instance label and discard all free-text labels and account fields.
/usr/bin/jq -cse '
  def instance_number:
    if type == "string" then
      [capture("\\AInstance (?<number>[1-9][0-9]?)\\z").number | tonumber][0]
    else
      null
    end;
  def omit_nulls: with_entries(select(.value != null));
  if length != 1 or .[0].cached != true or (.[0].accounts | type) != "array" then
    error("Expected a cached usage report")
  else
    {
      cached: true,
      providers: [
        .[0].accounts[]
        | select(has("sourceLabel") and .sourceLabel == null)
        | {
            provider: .driver,
            instanceNumber: (.displayName | instance_number),
            checkedAt: .limits.checkedAt,
            resetCredits: .limits.resetCredits.availableCount,
            windows: [
              .limits.windows[]
              | {
                  kind,
                  usedPercent,
                  resetsAt,
                  windowDurationMins
                }
              | omit_nulls
            ]
          }
        | omit_nulls
      ]
    }
  end
' <<< "$report"
