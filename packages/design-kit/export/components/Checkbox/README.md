# Checkbox

Turns options on, several at a time.

Takes effect on save. If it applies right away, use `Switch`. `round` marks something as finished, as in checklists and review findings.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `label` | `node` |  |
| `help` | `string` |  |
| `checked` | `boolean` |  |
| `defaultChecked` | `boolean` |  |
| `indeterminate` | `boolean` |  |
| `round` | `boolean` |  |
| `onChange` | `(checked: boolean) => void` |  |

## Example

```jsx
<div className="ls-demo col"><Checkbox label="Read events" defaultChecked/><Checkbox label="Create events" help="Invites go out from your account."/><Checkbox label="All calendars" indeterminate/><Checkbox label="Delete events" disabled/><Checkbox label="Reviewed" round defaultChecked/></div>
```
