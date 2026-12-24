# AccountLink

The account a service is signed in with.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `service` (required) | `string` |  |
| `icon` | `string` |  |
| `color` | `string` |  |
| `account` | `string` | Leave out when nothing is linked |
| `scopes` | `string` |  |
| `linkedAt` | `string` |  |
| `onLink` | `fn` |  |
| `onUnlink` | `fn` |  |

## Example

```jsx
const now='2026-12-23T21:00:00'; return <div className="ls-demo col"><AccountLink service="Calendar" icon="calendar" color="var(--info)" account="dana@relay.example" scopes="read and write" linkedAt="2026-12-02T10:00:00" now={now}/><AccountLink service="Payments" icon="card" color="var(--success)"/></div>
```
