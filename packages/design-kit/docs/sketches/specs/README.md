# Specs index and review

[UPT-353](https://linear.app/uptonm/issue/UPT-353/specs-page-looks-as-good-as-tasks) · [Tasks B reference](https://github.com/uptonm/agent-tools/blob/6207e857/docs/sketches/tasks/b.png)

Specs opens on the current source, with an index of 18 sample specs grouped by area. Each row gives the spec's purpose, last change, author, section count, and source freshness. Search reads spec contents, and the source filters distinguish specs checked against GitHub main in the past 24 hours from overdue checks. A focused decision queue shows the proposals that currently need attention. Landed changes are in each spec's history, next to the text they changed.

The reader shows the path on `main`, the last sync, any pending proposal, and related work. Its table of contents tracks the section in view and opens from a disclosure on a phone. Review shows the task, proposer, diff, and recommendation. The decision panel sits beside the diff on desktop and below it on a phone. Accept turns primary once the reader confirms the diff. Leave pending and Send back also advance. Sending back asks for a note.

All states, authors, and decisions use sample data. Queue has its own simulated source at `docs/specs/queue.md`. Provider marks for agent authors come from the Usage sketch under the license in `marks/LICENSE`. The running sketch uses local state for decisions. The hosted page, its owner checks, and the Specs and GitHub permissions stay in the app.

Akira reviewed the earlier rounds against Tasks B and asked for a denser grouped index, clearer check dates, richer reading content, and one place to confirm the diff and decide. The [reviewed revision](https://github.com/uptonm/agent-tools/commit/182202ae) incorporated that feedback. The captures here also cover the hosted index’s loading and first-use layouts. The related builds shipped in [#148](https://github.com/uptonm/agent-tools/pull/148), [#151](https://github.com/uptonm/agent-tools/pull/151), and [#156](https://github.com/uptonm/agent-tools/pull/156).

Run `bun packages/design-kit/docs/sketches/specs/serve.ts` from the repo root and open the printed address. Select Queue to read the spec, or Review Queue to start with the proposal. Add `?state=loading`, `?state=disconnected`, `?state=repos-off`, `?state=empty`, or `?state=unread` to open a specific index state. Search for a word that appears in a spec body to see content matches, or enter text that appears nowhere to see the empty search result.

| Width        | Index                      | Reader                    | Review                                                    | Empty                      | Loading                        |
| ------------ | -------------------------- | ------------------------- | --------------------------------------------------------- | -------------------------- | ------------------------------ |
| Desktop 1440 | [Index](desktop-index.png) | [Queue](desktop-read.png) | [Review](desktop-review.png)                              | [Empty](desktop-empty.png) | [Loading](desktop-loading.png) |
| Phone 390    | [Index](phone-index.png)   | [Queue](phone-read.png)   | [Diff](phone-review.png) · [Decision](phone-decision.png) | [Empty](phone-empty.png)   | [Loading](phone-loading.png)   |

Verified the running sketch at 1440, 390, and 320 CSS pixels. The views fit without horizontal scrolling with code wrapping on. The phone contents disclosure, review link, and decision buttons have 44-pixel touch targets.
