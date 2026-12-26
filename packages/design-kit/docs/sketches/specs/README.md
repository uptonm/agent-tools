# Specs

[UPT-353](https://linear.app/uptonm/issue/UPT-353/specs-page-looks-as-good-as-tasks)

Handbook and Recent changes are two tabs on one page. Handbook opens by default and groups the living documentation by topic. Recent changes shows a dated history and can narrow it to proposals that need a decision.

The sketch uses 18 sample specs across six topics. Public specs live in GitHub and private artifacts live separately in R2. Spec titles open the current text on `main`. Review links on Handbook cards and proposed entries in Recent changes open the same diff-first review page. Accept becomes available after the reader confirms the diff. Each decision advances to the next proposal with a fresh confirmation. Decisions affect only the sample data.

Run `bun packages/design-kit/docs/sketches/specs/serve.ts` from the repo root and open the printed address.

| Width        | Handbook                         | Recent changes                        | Reader                    | Review                     |
| ------------ | -------------------------------- | ------------------------------------- | ------------------------- | -------------------------- |
| Desktop 1440 | [Handbook](desktop-handbook.png) | [Recent changes](desktop-changes.png) | [Queue](desktop-read.png) | [Diff](desktop-review.png) |
| Phone 390    | [Handbook](phone-handbook.png)   | [Recent changes](phone-changes.png)   | [Queue](phone-read.png)   | [Diff](phone-review.png)   |
