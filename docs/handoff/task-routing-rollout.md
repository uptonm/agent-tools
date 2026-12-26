# First rollout of task routing

The December 26 backfill for [UPT-348](https://linear.app/uptonm/issue/UPT-348/open-tasks-get-difficulty-and-risk-labels-in-one-pass) found 21 open tasks with approved text. One more task was listed as Not ready and still needed approval. A title and description scan flagged 55 of 118 Agent Tools backlog issues for review. Some hits came from design briefs, test instructions, or work already set aside.

## Apply the reviewed labels

1. Have Mike spot-check the task list in Approvals. The list calls out proposed Sensitive labels so Mike can correct them before the batch.
2. Use `agent-tools linear list-labels --team UPT` to verify the Difficulty group contains Light, Standard and Hard, and that Sensitive is a standalone label. With a Difficulty label and no Sensitive label, Linear records Routine by absence.
3. Refresh the live queue and the affected issues. Check for changes to the reviewed text or existing routing labels before applying that issue's row. Use `agent-tools linear update-issue --issue <id> --add-labels <label-ids> --confirm` for the approved batch, then read the issues back. Keep other labels and the issue text intact.
4. In Tasks, check the difficulty and risk chips, including the visible reason on any row that stays unlabeled or whose risk was raised by the pickup scan. Existing builders keep their models. The labels apply when a reviewer or retry starts.

## Verify Queue settings before the first routed pickup

Compare the live pools, in order, with [UPT-346](https://linear.app/uptonm/issue/UPT-346/queue-settings-holds-five-model-pools-not-one-list). Check the provider, model and effort of every entry. The branch defaults matched all five seed lists on December 26. Confirm the saved pools on the Tasks page, since saved choices take precedence over the defaults.
