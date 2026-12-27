# Activity operations ledger

[UPT-352](https://linear.app/uptonm/issue/UPT-352) shows a work session with fictional execution records and real Agent Tools task references. It uses the [Tasks B desktop](https://github.com/uptonm/agent-tools/blob/6207e857/docs/sketches/tasks/b.png) and [phone](https://github.com/uptonm/agent-tools/blob/6207e857/docs/sketches/tasks/b-phone.png) layouts as references. The ledger sits on a raised surface with an attention rail on desktop. The phone toolbar opens filters and the breakdown in sheets. Routine reads from the same worker, tool, and task open as a group. Exceptions keep individual records.

The summary covers the entire Dec 25–26 ET sample. Day headers show counts for each day in the view. Filter counts show results for each tab with the current search and facets. The rail’s share bars use the matching calls as their denominator. Duration bars use a common scale across the sample.

The pending production promotion opens a read-only approval sketch. The failed GitHub merge shows the request, Akira’s approval for Mike, the attempt, its refusal, and a link to find the checks in Activity. Task links open Linear.

From the repository root, run `bun install`, then `bun packages/design-kit/docs/sketches/activity/serve.ts` and open the printed address. Add `?state=empty` for an account with no calls or `?state=loading` for the loading frame. Search for an unmatched term to see the filtered empty state. All interactions run on the sample records.

Akira’s review moved exceptions into a rail with next actions, tightened the summary, and aligned the row metadata with the Tasks B density. The browser check covered 320–1440 px, including both sides of the rail breakpoint, the phone sheets, grouped reads, and the link from the failed merge to its checks.

Mike approved the sketch with 4 px more space between each connector tile and the row text on desktop and phone.

| View               | 1440 × 900                     | 390 × 844                  |
| ------------------ | ------------------------------ | -------------------------- |
| Operations ledger  | [Desktop](desktop.png)         | [Phone](phone.png)         |
| Failed call detail | [Desktop](desktop-detail.png)  | [Phone](phone-detail.png)  |
| No calls yet       | [Desktop](desktop-empty.png)   | [Phone](phone-empty.png)   |
| Loading            | [Desktop](desktop-loading.png) | [Phone](phone-loading.png) |
