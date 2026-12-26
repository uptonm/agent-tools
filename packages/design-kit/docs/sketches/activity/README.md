# Activity sketch

UPT-352 shows a compact log with a separate page for each call. The list keeps source, elapsed time and useful target names in a muted line. Status chips identify exceptions and who answered an approval. Detail pages show the recorded inputs, result, caller address, and approval history. The failure example links back to its approval request, and detail pages show recent calls from the same caller. The sample approver and receipt illustrate fields the live Activity response does not currently expose.

Search matches an actor, action or target. Desktop shows both filter groups in the toolbar. On phones, Filters opens a sheet.

From the repository root, run `bun packages/design-kit/docs/sketches/activity/serve.ts` and open the printed address. Use `?scene=empty` or `?scene=loading` for the other list states. The sketch uses made-up calls and local assets.

| View                   | 1440 × 900                    | 390 × 844                 |
| ---------------------- | ----------------------------- | ------------------------- |
| Log                    | [Desktop](desktop.png)        | [Phone](phone.png)        |
| Call detail            | [Desktop](desktop-detail.png) | [Phone](phone-detail.png) |
| Fully visible log rows | 19                            | 13                        |
