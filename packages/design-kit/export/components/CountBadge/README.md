# CountBadge

How many things are waiting.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `count` (required) | `number` |  |
| `max` | `number` |  |
| `tone` | `'accent'` |  |
| `label` | `string` | Read aloud after the number |

## Example

```jsx
<div className="ls-demo"><CountBadge count={3}/><CountBadge count={12} tone="accent" label="approvals"/><CountBadge count={240}/></div>
```
