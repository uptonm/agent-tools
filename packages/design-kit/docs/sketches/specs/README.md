# Specs sketch

[UPT-353](https://linear.app/uptonm/issue/UPT-353/specs-page-looks-as-good-as-tasks) · [Tasks B reference](https://github.com/uptonm/agent-tools/tree/tasks-redesign/docs/sketches/tasks)

Run `bun packages/design-kit/docs/sketches/specs/serve.ts` from the repository root and open the address it prints. Restart it after changing the source.

- The sample library has 18 specs grouped across four repos, with five changes awaiting review.
- Open a title to read the spec on its own page. **Review** opens a separate detail page with the summary, risk, and diff.
- Accept after confirming you read the diff or file. Restoring the earlier copy or leaving a new spec pending also advances the review. The list tracks resolved changes and still shows changes left pending. For a deleted file, accepting offers undo and explains Git history recovery.
- `/?scene=loading`, `/?scene=empty`, `/?scene=no-files`, and `/?scene=repo-error` show alternative states.

Specs are living descriptions of how a system works and evolve alongside its code. Public specs live in GitHub. Private artifacts live separately in R2. The sketch reflects the current site's acceptance behavior in sample data. Mike's Dec 25 decision about which version agents read is tracked separately in [UPT-344](https://linear.app/uptonm/issue/UPT-344).

## Review images

- [Desktop list](desktop.png) and [review detail](desktop-review.png) at 1440 × 900
- [Phone list](phone.png) and [review detail](phone-review.png) at 390 × 844
