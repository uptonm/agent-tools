# StatusIndicator

A dot and a word for live state.

Always write the word. For workflow states of a task use `StatusIcon`.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `tone` | `'neutral' \| 'success' \| 'warning' \| 'danger' \| 'info' \| 'accent'` |  |
| `hollow` | `boolean` | Off or paused |
| `busy` | `boolean` | Spinner instead of the dot |
| `children` (required) | `string` |  |

## Example

```jsx
<div className="ls-demo" style={{gap:20}}><StatusIndicator tone="success">Connected</StatusIndicator><StatusIndicator busy>Connecting</StatusIndicator><StatusIndicator tone="warning">Slow</StatusIndicator><StatusIndicator tone="danger">Offline</StatusIndicator><StatusIndicator hollow>Paused</StatusIndicator></div>
```
