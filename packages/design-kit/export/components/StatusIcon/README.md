# StatusIcon

Workflow state of a task: a ring that fills as work moves.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `status` (required) | `'backlog' \| 'todo' \| 'progress' \| 'review' \| 'done' \| 'canceled'` |  |
| `size` | `number` |  |
| `label` | `string` |  |

## Example

```jsx
<div className="ls-demo" style={{gap:20}}>{Object.keys(statusLabels).map(s=><span key={s} className="ls-row"><StatusIcon status={s}/>{statusLabels[s]}</span>)}</div>
```
