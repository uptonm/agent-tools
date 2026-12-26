#!/bin/bash
set -euo pipefail

# The systemd unit supplies the executable and any local base directory.
t3=$1
shift
report=$("$t3" usage limits "$@" </dev/null)

# This is the only output sent to the socket. The official command groups
# native instances by account. Keep its instance display label when it's safe.
/usr/bin/jq -cse '
  def public_label($private):
    if type != "string" then null else
      gsub("^\\s+|\\s+$"; "") as $name
      | ($name | ascii_downcase) as $lower
      | if $name == "" or ($name | test("@|[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}"; "i"))
           or any($private[]; . as $part | $lower | contains($part))
        then null
        else $name
        end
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
        | ([.email, .id, .plan, .workspaceId] | map(strings | ascii_downcase | select(length > 0))) as $private
        | {
            provider: .driver,
            instanceLabel: (.displayName | public_label($private)),
            checkedAt: .limits.checkedAt,
            resetCredits: .limits.resetCredits.availableCount,
            windows: [
              .limits.windows[]
              | {
                  kind,
                  label: (.label | public_label($private)),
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
