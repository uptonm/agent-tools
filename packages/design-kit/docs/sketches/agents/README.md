# Agents, sketched

[UPT-355](https://linear.app/uptonm/issue/UPT-355/agents-page-looks-as-good-as-tasks) uses Tasks B as its reference. The roster aligns Reads, Writes, and last use on desktop. The detail page uses Allow, Ask, and Off segments for service defaults and tool overrides. The roster shows waiting, allowed, disconnected, and failed sign-ins in compact groups. Open a row for permission settings or connection diagnostics. Presets and connection instructions are under Setup.

A row’s Pause or Resume button changes just that agent. Pause all temporarily blocks the row controls. Resuming all restores each agent’s own setting. T3 workers use machine access through the queue and keep running during either pause.

| View              | Desktop at 1440 px            | Phone at 390 px           |
| ----------------- | ----------------------------- | ------------------------- |
| Roster            | [Desktop](desktop.png)        | [Phone](phone.png)        |
| Agent permissions | [Desktop](detail-desktop.png) | [Phone](detail-phone.png) |

From the repository root, run `bun install`, `bun run build:kit`, then `bun packages/design-kit/docs/sketches/agents/serve.ts`. Open the address it prints. Use `/#/chatgpt` for the illustrated agent, `/#/notebook` for the failed sign-in, and `/#/setup` for setup. Try `/?view=empty`, `/?view=loading`, or `/?view=paused` for other roster states. Controls demonstrate layout and transitions with fixture data.
