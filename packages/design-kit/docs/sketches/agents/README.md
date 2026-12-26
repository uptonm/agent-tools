# Agents, sketched

[UPT-355](https://linear.app/uptonm/issue/UPT-355/agents-page-looks-as-good-as-tasks) uses the Tasks B sketch as its reference. The waiting card comes first, followed by allowed and disconnected agents and failed sign-ins. The ring shows how many current sign-ins the owner has allowed. Permission summaries sit under agent names. Full return addresses are in agent settings or failed sign-in details.

Each allowed agent has a Pause or Resume button. It updates that row immediately. Pause all temporarily blocks the row controls and keeps each individual setting for when you resume all agents. T3 workers use machine access through the queue and keep working during either pause.

Presets and connection instructions sit on the base surface beside the desktop card. Below 1120 px, the same content opens in a sheet. At 768 px and below, the sidebar becomes the site's bottom tabs and the state and action move underneath each identity.

| Capture                | Viewport   |
| ---------------------- | ---------- |
| [Desktop](desktop.png) | 1440 × 900 |
| [Phone](phone.png)     | 390 × 844  |

From the repository root, run `bun install`, `bun run build:kit`, then `bun packages/design-kit/docs/sketches/agents/serve.ts`. Open the address it prints. The default view uses a populated roster. Try `/?view=empty`, `/?view=loading` or `/?view=paused` for the other states. The controls illustrate layout and transitions with fixture data.
