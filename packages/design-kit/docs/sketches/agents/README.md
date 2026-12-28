# Agents design sketch

[UPT-355](https://linear.app/uptonm/issue/UPT-355/agents-page-looks-as-good-as-tasks) · [Tasks B desktop](https://github.com/uptonm/agent-tools/blob/6207e857/docs/sketches/tasks/b.png) · [Tasks B phone](https://github.com/uptonm/agent-tools/blob/6207e857/docs/sketches/tasks/b-phone.png)

The roster brings the pending sign-in to the top, then shows who is signed in, what they can do, and when they last used their access. The desktop rail groups queue controls and recent access. On phones that rail follows the roster, and one Menu opens the app navigation. Agent detail uses one open service at a time, with access bars and individual tool settings.

The reviewed design came from [Akira’s rounds on the original sketch](https://github.com/uptonm/agent-tools/commit/ae987f72). That feedback asked for concrete effective permissions, distinct sign-in identities, a clear pending decision, and queue controls apart from sign-in controls. This pass follows the current roster and detail behavior shipped in [#154](https://github.com/uptonm/agent-tools/pull/154), [#158](https://github.com/uptonm/agent-tools/pull/158), and [#164](https://github.com/uptonm/agent-tools/pull/164).

Pause all sign-ins preserves individual pauses and lets the queue take new work. Pause agents and queue also holds new starts, worker replies, and merges. Each Resume button clears its own pause. The owner’s own machine sign-in keeps working. The full catalog, its shared editor, permission inheritance, and the approval rules belong to the hosted app. The sketch uses a representative tool sample and local state for its controls. The Claude mark comes from the Tasks sketch under the [T3 Code MIT license](../../../../../apps/mcp/public/logos/t3-code-LICENSE.txt).

| View         | Desktop at 1440 px             | Phone at 390 px                                     |
| ------------ | ------------------------------ | --------------------------------------------------- |
| Roster       | [Desktop](desktop.png)         | [Phone](phone.png) · [Scrolled](phone-scrolled.png) |
| Agent detail | [Desktop](detail-desktop.png)  | [Phone](detail-phone.png)                           |
| First use    | [Desktop](empty-desktop.png)   | [Phone](empty-phone.png)                            |
| Loading      | [Desktop](loading-desktop.png) | [Phone](loading-phone.png)                          |

Run `bun install`, `bun run build:kit`, then `bun packages/design-kit/docs/sketches/agents/serve.ts` from the repository root. Open the printed address. Use `?view=empty`, `?view=loading`, `?view=paused`, or `?view=combined` for a specific roster state. Try `/#/muse`, `/#/claude-sign-in`, or `/#/setup` for settings, the pending decision, or setup.

Checked the running sketch at 1440, 390, and 320 CSS pixels. The roster, first-use, loading, agent detail, waiting sign-in, combined pause, and setup views fit without clipped content or horizontal scrolling. Phone controls use 44-pixel targets. Browser checks also exercised the phone Menu, empty search results, and resuming the two pauses independently.
