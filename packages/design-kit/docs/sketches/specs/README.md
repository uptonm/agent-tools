# Specs sketch

[UPT-353](https://linear.app/uptonm/issue/UPT-353/specs-page-looks-as-good-as-tasks) · [Tasks B reference](https://github.com/uptonm/agent-tools/tree/tasks-redesign/docs/sketches/tasks)

Run `bun packages/design-kit/docs/sketches/specs/serve.ts` from the repository root and open the address it prints. Restart it after changing the source.

- `/` shows the library and changes awaiting review. Search the sample text, filter by repo, or open Backups to see a diff, contents, and a code block with a wrap control.
- `/?scene=loading`, `/?scene=empty`, `/?scene=no-files`, and `/?scene=repo-error` show the loading, disconnected, connected-empty, and read-error states.
- On a phone, use the Review tab for the same repo cards and bulk actions shown beside the list on desktop.

Specs are living descriptions of how a system works and evolve alongside its code. Here the review panel reflects the current site's acceptance behavior. Mike's Dec 25 decision about which version agents read is tracked separately in [UPT-344](https://linear.app/uptonm/issue/UPT-344). The sketch's review actions change only the sample data in memory.

## Review images

- [Desktop, 1440 × 900](desktop.png)
- [Phone, 390 × 844](phone.png)
