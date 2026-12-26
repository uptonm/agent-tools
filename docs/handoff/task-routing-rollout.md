# First rollout of task routing

The December 26 backfill for [UPT-348](https://linear.app/uptonm/issue/UPT-348/open-tasks-get-difficulty-and-risk-labels-in-one-pass) found 21 open tasks with approved text. One more task was listed as Not ready and still needed approval. A title and description scan flagged 55 of 118 Agent Tools backlog issues for review. Some hits came from design briefs, test instructions, or work already set aside.

## Batch Mike approved

| Difficulty | Risk                     | Issue numbers in UPT                                                                                              |
| ---------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Light      | Routine                  | 348                                                                                                               |
| Standard   | Routine                  | 346, 350–358                                                                                                      |
| Standard   | Sensitive                | 342, 345, 359, 360, 365, 367, 369, 371                                                                            |
| Hard       | Sensitive                | 347, 366                                                                                                          |
| Standard   | Sensitive (backlog scan) | 131, 132, 146, 147, 148, 175, 176, 181, 183, 185, 197, 243, 261, 324, 326, 327, 329, 330, 331, 332, 333, 375, 376 |
| Hard       | Sensitive (backlog scan) | 163, 194, 317                                                                                                     |

UPT-374 still needs its own approval. The design briefs and UPT-348 mention words the pickup scan looks for, so their rows can show Raised by scan even with Routine in the reviewed list.

## Apply the reviewed labels

1. Use `agent-tools linear list-labels --team UPT` to verify the Difficulty group contains Light, Standard and Hard, and that Sensitive is a standalone label. The batch waits for those labels or the CLI that can create the group. With a Difficulty label and no Sensitive label, Linear records Routine by absence.
2. Refresh the live queue and the affected issues. Check for changes to the reviewed text or existing routing labels before applying that issue's row. Use `agent-tools linear update-issue --issue <id> --add-labels <label-ids> --confirm` for the approved batch, then read the issues back. Keep other labels and the issue text intact.
3. In Tasks, check the difficulty and risk chips, including the visible reason on any row that stays unlabeled or whose risk was raised by the pickup scan. Existing builders keep their models. The labels apply when the queue picks a new builder or retries a task. The reader pool is saved for later.

## Verify Queue settings before the first routed pickup

Compare the live pools, in order, with [UPT-346](https://linear.app/uptonm/issue/UPT-346/queue-settings-holds-five-model-pools-not-one-list). Check the provider, model and effort of every entry. The branch defaults matched all five seed lists on December 26. Confirm the saved pools on the Tasks page, since saved choices take precedence over the defaults.
