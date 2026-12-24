# PriorityIcon

Priority of a task, as bars.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `level` (required) | `0 \| 1 \| 2 \| 3 \| 4` | None, urgent, high, medium, low |
| `size` | `number` |  |

## Example

```jsx
<div className="ls-demo" style={{gap:20}}>{priorityLabels.map((p,i)=><span key={p} className="ls-row"><PriorityIcon level={i}/>{p}</span>)}</div>
```
