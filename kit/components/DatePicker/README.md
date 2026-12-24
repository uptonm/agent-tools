# DatePicker

Picks a date, or a start and end.

Arrow keys move by day and week. Values are plain `YYYY-MM-DD` strings with no time zone.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `value` | `string \| string[]` |  |
| `defaultValue` | `string \| string[]` |  |
| `onChange` | `(value) => void` |  |
| `range` | `boolean` |  |
| `min` | `string` |  |
| `today` | `string` |  |
| `placeholder` | `string` |  |

## Example

```jsx
<div className="ls-demo" style={{minHeight:340,alignItems:'flex-start',gap:80}}><DatePicker today="2026-12-23" defaultOpen defaultValue="2026-12-29"/><DatePicker today="2026-12-23" range defaultOpen defaultValue={['2026-12-14','2026-12-18']}/></div>
```
