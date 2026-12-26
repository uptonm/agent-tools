# Specs index and review

[UPT-353](https://linear.app/uptonm/issue/UPT-353/specs-page-looks-as-good-as-tasks)

Specs opens on the current source, with an index of 18 sample specs grouped by area. Each row gives the spec's purpose, last change, author, section count, and source freshness. Search reads spec contents, and the source filters distinguish specs checked against GitHub main in the past 24 hours from overdue checks. A focused decision queue shows the proposals that currently need attention. Landed changes are in each spec's history, next to the text they changed.

The reader shows the path on `main`, the last sync, any pending proposal, and related work. Its table of contents tracks the section in view. Review shows the task, proposer, diff, and recommendation. The decision panel holds the read confirmation and all three actions. Accept turns primary once the reader confirms the diff. Leave pending and Send back also advance; sending back asks for a note. All states, authors, and decisions use sample data. Queue has its own simulated source at `docs/specs/queue.md`. Provider marks for agent authors come from the Usage sketch under the license in `marks/LICENSE`.

Run `bun packages/design-kit/docs/sketches/specs/serve.ts` from the repo root and open the printed address. Select Queue to read the spec, or Review Queue to start with the proposal.

| Width        | Index                      | Reader                    | Review                                                    |
| ------------ | -------------------------- | ------------------------- | --------------------------------------------------------- |
| Desktop 1440 | [Index](desktop-index.png) | [Queue](desktop-read.png) | [Review](desktop-review.png)                              |
| Phone 390    | [Index](phone-index.png)   | [Queue](phone-read.png)   | [Diff](phone-review.png) · [Decision](phone-decision.png) |
