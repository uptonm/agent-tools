# Activity sketch

UPT-352 keeps the Timeline full width. The Exceptions band above it shows counts for approval requests, failed calls, and calls with no recorded end. Selecting a count filters the timeline, and selecting it again clears that outcome. With no exceptions, the band becomes a short status line. Day and hour bands anchor the time rail.

Desktop puts call type, source, caller, and search on one toolbar. Phones keep search and open the three filters in a sheet. Each call opens a separate page with its result, approval and answer, inputs, and call metadata. The failure example links to its original approval request. The sampled approver and receipt represent fields the live Activity response does not currently expose. Usage appears in the sketch sidebar.

Run `bun packages/design-kit/docs/sketches/activity/serve.ts` from the repository root. Add `?scene=empty` or `?scene=loading` to the printed address to review those states. The sketch uses made-up calls and local assets.

| View                    | 1440 × 900                    | 390 × 844                 |
| ----------------------- | ----------------------------- | ------------------------- |
| Timeline and exceptions | [Desktop](desktop.png)        | [Phone](phone.png)        |
| Call detail             | [Desktop](desktop-detail.png) | [Phone](phone-detail.png) |
