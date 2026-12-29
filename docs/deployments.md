# Production trains

Merge each green pull request as usual. [CI](../.github/workflows/ci.yml) still checks pull requests and each eligible main push. The [production train](../.github/workflows/train.yml) takes one snapshot of main at the GitHub event. Later merges wait for the next event.

## When it runs

All times are America/New_York, including daylight saving time. From 07:07 through 22:07 a train leaves every 90 minutes. One overnight run at 03:07 leaves at least four hours between scheduled departures, including on the spring clock change. The 07:07 run catches up. GitHub can delay or drop schedules. Each event considers the whole outstanding range once, with no replay of missed slots.

GitHub Actions already runs main checks and exchanges OIDC credentials. Its [timezone scheduling and concurrency queue](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax) keep a run history and serialize manual and scheduled runs through release. Empty runs cost a short GitHub job and no Vercel build. The old push trigger would build every merge. The hosted quarter-hour clock would need dispatch access and a working production app to repair production. GitHub runs independently of that clock and worker cordons or drains. To hold production, disable Production train in Actions and let any active run finish. Re-enable it and dispatch once to catch up.

## Deploy now

In [Production train](https://github.com/uptonm/agent-tools/actions/workflows/train.yml), choose **Run workflow**, **main**, a reason and **Run workflow**. For example, from a signed-in checkout run `gh workflow run train.yml --ref main -f reason=urgent-fix`. Use this for urgent fixes, owner waits, feedback, security, outages or retry. Always start a fresh run. A rerun of an old event cannot deploy. No label, commit message or pull request can request a deploy.

The run records the requester, reason, target and result. Its summary lists the range and PR or task numbers found in main commit subjects. Vercel metadata stores the base, deployed SHA and run ID. Compare the current production SHA with main to see what waits. The queue checks whether the running site's TRAIN_SHA contains the merge before finishing its task.

## Failure and recovery

The marker is Vercel's ready production target. The first run uses its existing Git commit metadata. This workflow change itself waits for the first train or dispatch. After merge, check the main push and train jobs, match the ready production commit to the range, check the hosted app with `agent-tools who` and verify any CLI release tag points to the deployed SHA. The previous queue version can still finish tasks on green checks until that first deploy.

The train waits for successful main push CI. Only the existing spec-only exclusion carries forward. Eligibility is separate from the full range so future filters can defer commits without losing them. No other paths are excluded. The train compares the CLI again under the production lock. A single Vercel build runs the existing migrations and the job verifies the new production target before publishing a changed CLI. A failed build leaves the old target and publishes nothing. Fix failed checks or access first, then dispatch or wait. If release alone fails, the site stays live. The next nonempty train compares against the last published release again. Check for a partial tag before retrying publication.

For rollback, hold trains, wait for active work to finish and use Vercel's **Instant Rollback** to the previous successful production deployment. Verify the live commit and hosted app. Database migrations and published CLI releases remain in place, so check compatibility first. Vercel pauses automatic promotion after rollback. Restore promotion deliberately with a known good production deployment, verify the target, then resume trains with corrected main. Never rerun an old push to roll back.
