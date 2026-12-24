# Badge

A word of status on a tinted chip.

The tint carries tone; the words stay in `text` so they read on every surface. On a button or another raised control use `accent-deep`: the tints get lost there.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `tone` | `'neutral' \| 'success' \| 'warning' \| 'danger' \| 'info' \| 'accent' \| 'accent-deep'` |  |
| `icon` | `string` |  |
| `children` (required) | `node` |  |

## Example

```jsx
<div className="ls-demo"><Badge>Draft</Badge><Badge tone="success" icon="check">Approved</Badge><Badge tone="warning">Expires soon</Badge><Badge tone="danger">Revoked</Badge><Badge tone="info">Read only</Badge><Badge tone="accent">Beta</Badge><Badge tone="accent-deep">Last used</Badge></div>
```
