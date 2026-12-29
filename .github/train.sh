#!/usr/bin/env bash
set -euo pipefail

# Never print the response. A project can include environment variables.
vercel_read() {
  curl --fail --silent --show-error --max-time 25 --retry 2 \
    -H "Authorization: Bearer $VERCEL_TOKEN" \
    "https://api.vercel.com/$1?teamId=$VERCEL_ORG_ID${2:-}"
}

production() {
  local id
  id=$(vercel_read "v9/projects/$VERCEL_PROJECT_ID" |
    jq -er '.targets.production | select(.readyState == "READY") | .id | select(test("^dpl_[a-zA-Z0-9]+$"))') || return 1
  vercel_read "v13/deployments/$id" |
    jq -er --arg project "$VERCEL_PROJECT_ID" '
      select(.projectId == $project and .readyState == "READY" and .target == "production")
      | (.meta.trainSha // .meta.githubCommitSha // .gitSource.sha)
      | select(test("^[a-f0-9]{40}$"))'
}

# Only docs/specs pushes already excluded by CI can follow the checked commit.
wait_for_ci() {
  local checked=$1 result
  for ((i=0; i<72; i++)); do
    result=$(gh api "repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=$checked" |
      jq -r --arg sha "$checked" '
        .workflow_runs[0] | select(.head_sha == $sha and .event == "push" and .head_branch == "main")
        | .conclusion // "pending"')
    case "$result" in
      success) return ;;
      pending|"") sleep 15 ;;
      *) echo "Main CI on $checked ended with $result."; return 1 ;;
    esac
  done
  echo "No green main CI for $checked."
  return 1
}

test "$(git rev-parse HEAD)" = "$GITHUB_SHA"
case "$1" in
  plan)
    case "$GITHUB_EVENT_NAME/${REASON:-}" in
      schedule/|workflow_dispatch/urgent-fix|workflow_dispatch/owner-waiting|workflow_dispatch/feedback|workflow_dispatch/security|workflow_dispatch/outage|workflow_dispatch/retry) ;;
      *) exit 1 ;;
    esac
    echo "$GITHUB_EVENT_NAME by GitHub account $GITHUB_ACTOR_ID (${REASON:-scheduled}) for $GITHUB_SHA" >> "$GITHUB_STEP_SUMMARY"
    base=$(production)
    if [[ $base == "$GITHUB_SHA" ]]; then
      echo "Already live." >> "$GITHUB_STEP_SUMMARY"
      exit 0
    fi
    git merge-base --is-ancestor "$base" "$GITHUB_SHA"
    range="$base..$GITHUB_SHA"
    # Keep eligibility separate from the range. Include intervening spec commits.
    checked=$(git rev-list --first-parent -1 "$range" -- . ':(exclude)docs/specs/**')
    if [[ -z $checked && $GITHUB_EVENT_NAME == schedule ]]; then
      echo "Only spec updates since $base." >> "$GITHUB_STEP_SUMMARY"
      exit 0
    fi
    {
      echo "Range $range"
      git log --first-parent --format=%s "$range" |
        grep -Eio '#[0-9]+|UPT-[0-9]+' | sort -u || true
    } >> "$GITHUB_STEP_SUMMARY"
    if [[ -z $checked ]]; then
      checked=$(git rev-list --first-parent -1 "$base" -- . ':(exclude)docs/specs/**')
    fi
    wait_for_ci "$checked"
    echo "base=$base" >> "$GITHUB_OUTPUT"
    ;;
  deploy)
    test -n "$BASE" && test "$BASE" != "$GITHUB_SHA" || exit 1
    test "$(production)" = "$BASE"
    # A runner may have disappeared while a remote build was still running.
    vercel_read v7/deployments "&projectId=$VERCEL_PROJECT_ID&target=production&state=BUILDING,QUEUED,INITIALIZING&limit=1" |
      jq -e '.deployments == []' >/dev/null
    .github/vercel/node_modules/.bin/vercel deploy --prod \
      --meta "trainSha=$GITHUB_SHA" --meta "trainBase=$BASE" --meta "trainRun=$GITHUB_RUN_ID" \
      --env "TRAIN_SHA=$GITHUB_SHA"
    test "$(production)" = "$GITHUB_SHA"
    echo "Live $BASE..$GITHUB_SHA" >> "$GITHUB_STEP_SUMMARY"
    ;;
  *) exit 1 ;;
esac
