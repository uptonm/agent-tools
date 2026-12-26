# Activity sketch

UPT-352 explores the Activity page in the Tasks B style. The existing call data drives the day groups, filters and approval state. Each day’s ring shows how many of the displayed calls completed successfully. Approval rows name the owner who answered and the call outcome. Where the agent has fetched the answer, a quiet note acknowledges receipt. The sketch samples that receipt from the approval record; the Activity response does not currently expose it. The waiting row opens a sample approval in a dialog on desktop and a sheet on phones.

From the repository root, run `bun packages/design-kit/docs/sketches/activity/serve.ts` and open the printed address. Use `?scene=empty` or `?scene=loading` to see the other states. The sketch uses made-up calls and local assets.

| Image         | Viewport   |
| ------------- | ---------- |
| `desktop.png` | 1440 × 900 |
| `phone.png`   | 390 × 844  |
