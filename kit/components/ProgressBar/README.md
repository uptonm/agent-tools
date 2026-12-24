# ProgressBar

Progress with a known end. Leave out `value` when it has none.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `value` | `number` | 0 to 100 |
| `label` | `string` |  |
| `detail` | `string` |  |
| `tone` | `'success' \| 'danger'` |  |

## Example

```jsx
<div className="ls-demo col" style={{maxWidth:420}}><ProgressBar label="Installing Relay 4.12" value={64}/><ProgressBar label="Backup" value={100} tone="success" detail="Done"/><ProgressBar label="Looking for devices" detail=""/></div>
```
