# ActivityRow

One event in a feed: who, what, when.

Write it as a sentence in the past tense. Bold the thing acted on.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `actor` | `string` |  |
| `bot` | `boolean` |  |
| `icon` | `string` | Replaces the avatar |
| `tone` | `'success' \| 'warning' \| 'danger'` |  |
| `at` | `string` |  |
| `now` | `string` |  |
| `detail` | `node` |  |
| `children` (required) | `node` |  |

## Example

```jsx
const now='2026-12-23T21:00:00'; return <div className="ls-demo col"><ul className="ls-feed"><ActivityRow actor="Dana" icon="check" tone="success" at="2026-12-23T20:44:00" now={now}>approved <b>Create an event</b></ActivityRow><ActivityRow actor="Trip planner" bot at="2026-12-23T20:44:10" now={now}>created <b>Dinner with Sam</b></ActivityRow></ul></div>
```
