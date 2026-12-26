# Agents, sketched

[UPT-355](https://linear.app/uptonm/issue/UPT-355/agents-page-looks-as-good-as-tasks) shows Muse and Claude in an access roster with sample permissions and history. The extra Claude sessions show what waiting, disconnected, and failed sign-ins look like. The Claude mark comes from the Tasks sketch and uses the [T3 Code MIT license](../../../../../apps/mcp/public/logos/t3-code-LICENSE.txt). Muse uses a neutral compass mark from the kit. The 192-tool fixture includes tools summarized by service, with a few editable examples shown for each.

Pause all applies to MCP sign-ins and keeps individual pause settings. This sketch shows the requested machine-access behavior: T3 workers keep running and picking up new work, and the signed-in CLI keeps the owner’s machine access. In the current implementation, the queue waits to start new work during Pause all. Individual Pause and Resume are sketched for [UPT-367](https://linear.app/uptonm/issue/UPT-367).

| View         | Desktop at 1440 px            | Phone at 390 px           |
| ------------ | ----------------------------- | ------------------------- |
| Roster       | [Desktop](desktop.png)        | [Phone](phone.png)        |
| Agent detail | [Desktop](detail-desktop.png) | [Phone](detail-phone.png) |

[Scrolled phone roster](phone-scrolled.png) shows the full paused Claude card and the queue workers section.

Run `bun install`, `bun run build:kit`, then `bun packages/design-kit/docs/sketches/agents/serve.ts` from the repository root. Open the address it prints. Try `/#/muse`, `/#/claude-sign-in`, or `/#/setup` for agent detail, the sign-in decision, and setup. The controls use local fixture data.
