# Agents, sketched

[UPT-355](https://linear.app/uptonm/issue/UPT-355/agents-page-looks-as-good-as-tasks) shows Muse and Claude in an access roster with sample permissions and history. The extra Claude sessions show what waiting, disconnected, and failed sign-ins look like. The Claude mark comes from the Tasks sketch and uses the [T3 Code MIT license](../../../../../apps/mcp/public/logos/t3-code-LICENSE.txt). Muse uses a monogram.

Pause all keeps individual pause settings. Running queue workers continue, and new queue work waits until Resume all. The signed-in CLI keeps the owner’s machine access. Individual Pause and Resume are sketched for [UPT-367](https://linear.app/uptonm/issue/UPT-367).

| View         | Desktop at 1440 px            | Phone at 390 px           |
| ------------ | ----------------------------- | ------------------------- |
| Roster       | [Desktop](desktop.png)        | [Phone](phone.png)        |
| Agent detail | [Desktop](detail-desktop.png) | [Phone](detail-phone.png) |

Run `bun install`, `bun run build:kit`, then `bun packages/design-kit/docs/sketches/agents/serve.ts` from the repository root. Open the address it prints. Try `/#/muse`, `/#/claude-sign-in`, or `/#/setup` for agent detail, the sign-in decision, and setup. The controls use local fixture data.
