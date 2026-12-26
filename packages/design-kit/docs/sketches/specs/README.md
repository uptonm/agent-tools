# Specs sketch

[UPT-353](https://linear.app/uptonm/issue/UPT-353/specs-page-looks-as-good-as-tasks) · [Tasks B reference](https://github.com/uptonm/agent-tools/tree/tasks-redesign/docs/sketches/tasks)

Run `bun packages/design-kit/docs/sketches/specs/serve.ts` from the repository root and open the address it prints. Restart it after changing the source.

- `/` shows the library and changes awaiting review. Search the sample text, filter by repo, or open Backups to see its summary, risk, and diff. Open the full spec to try the code wrapping control.
- `/?scene=loading`, `/?scene=empty`, `/?scene=no-files`, and `/?scene=repo-error` show the loading, disconnected, connected-empty, and read-error states.
- On a phone, use the Review tab for the same repo cards and review actions shown beside the list on desktop.

Specs are living descriptions of how a system works and evolve alongside its code. Here the review panel reflects the current site's acceptance behavior. Mike's Dec 25 decision about which version agents read is tracked separately in [UPT-344](https://linear.app/uptonm/issue/UPT-344). Public specs live in GitHub. Private artifacts live separately in R2.

Repo review opens one change at a time. Acceptance is enabled after you confirm reading the diff or file. A decision advances to the next change and updates the count. For a deleted spec, restore the last accepted copy or accept the deletion. After acceptance, you can undo it to put the copy back into review, or recover the file from Git history. Review actions change only the sample data in memory.

## Review images

- [Desktop, 1440 × 900](desktop.png)
- [Phone, 390 × 844](phone.png)
- [Desktop review](desktop-review.png)
- [Phone review](phone-review.png)
