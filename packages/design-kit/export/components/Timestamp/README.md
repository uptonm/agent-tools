# Timestamp

Relative time, with the full date on hover.

Under a week it reads “2h ago”, then a date. Pass `now` when rendering on a server.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `value` (required) | `string \| Date` |  |
| `now` | `string \| Date` |  |
| `children` | `string` | Overrides the text |

## Example

```jsx
<div className="ls-demo" style={{gap:20}}>{['2026-12-23T20:59:40','2026-12-23T20:48:00','2026-12-23T15:00:00','2026-12-21T09:00:00','2026-11-02T09:00:00'].map(t=><Timestamp key={t} value={t} now="2026-12-23T21:00:00"/>)}</div>
```
