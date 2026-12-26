# Activity stream sketch

UPT-352 gives the call log a time rail with day bands and colored rows for approval, failure, and unknown completion. The overview counts also filter the stream. Source, duration, and target stay on a quiet line. Routine successes carry no chip.

Desktop shows call type, source, caller, and search in the toolbar. Phones keep search and open the three filters in a sheet. A call opens a full page with the result, inputs, approval and answer, and recent calls from the same caller. The sampled approver and receipt represent fields the live Activity response does not currently expose.

From the repository root, run `bun packages/design-kit/docs/sketches/activity/serve.ts` and open the printed address. Add `?scene=empty` or `?scene=loading` for those states. The sketch uses made-up calls and local assets.

| View        | 1440 × 900                    | 390 × 844                 |
| ----------- | ----------------------------- | ------------------------- |
| Stream      | [Desktop](desktop.png)        | [Phone](phone.png)        |
| Call detail | [Desktop](desktop-detail.png) | [Phone](phone-detail.png) |
