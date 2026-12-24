# ConnectionStatus

Whether a service answers, and how to fix it.

`compact` is the dot and word alone. The full card adds the detail and one fix.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `status` (required) | `'connected' \| 'syncing' \| 'attention' \| 'expired' \| 'offline' \| 'off'` |  |
| `detail` | `string` |  |
| `compact` | `boolean` |  |
| `onFix` | `fn` |  |
| `fixLabel` | `string` |  |

## Example

```jsx
<div className="ls-demo col"><ConnectionStatus status="connected" detail="Last checked 2 min ago"/><ConnectionStatus status="expired" detail="Calendar signed you out on Dec 21" onFix={()=>{}} fixLabel="Sign in again"/><div className="ls-row" style={{gap:20}}>{['syncing','attention','offline','off'].map(s=><ConnectionStatus key={s} compact status={s}/>)}</div></div>
```
