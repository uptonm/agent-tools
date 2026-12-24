# Banner

A message about the whole page or workspace, across the top.

One at a time. Say what happened and offer the fix.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `tone` | `'neutral' \| 'info' \| 'success' \| 'warning' \| 'danger'` |  |
| `actions` | `node` |  |
| `onDismiss` | `fn` |  |
| `children` (required) | `node` |  |

## Example

```jsx
<div className="ls-stack" style={{gap:8}}><Banner tone="warning" actions={<Button size="sm">Reconnect</Button>} onDismiss={()=>{}}>Mail signed you out. Agents can’t send until you reconnect.</Banner><Banner tone="danger" actions={<Button size="sm">See status</Button>}>The home box has been offline for 12 minutes.</Banner><Banner onDismiss={()=>{}}>Relay 4.12 is ready to install.</Banner></div>
```
