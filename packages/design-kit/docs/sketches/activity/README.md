# Activity sketch

UPT-352 pairs an outcome-ranked Exceptions panel with a chronological Timeline. Approval requests, failed calls, and unfinished calls have their own sections. They remain in their original position in the Timeline. Day and hour bands anchor the time rail. Routine calls carry no status chip.

Desktop keeps the two views side by side and exposes the call type, source, caller, and outcome filters. Phones put exceptions first and move those filters to a sheet. Each row opens a call page with the result, approval and answer, and inputs in one record, alongside call metadata. The failure example links to its original approval request. The sampled approver and receipt represent fields the live Activity response does not currently expose.

Run `bun packages/design-kit/docs/sketches/activity/serve.ts` from the repository root. Add `?scene=empty` or `?scene=loading` to the printed address to review those states. The sketch uses made-up calls and local assets.

| View                    | 1440 × 900                    | 390 × 844                 |
| ----------------------- | ----------------------------- | ------------------------- |
| Timeline and exceptions | [Desktop](desktop.png)        | [Phone](phone.png)        |
| Call detail             | [Desktop](desktop-detail.png) | [Phone](phone-detail.png) |
