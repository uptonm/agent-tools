# ApiTokenRow

An API token: its start, scopes and last use.

Show the full token once, in a `CopyField`, right after it is made.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `name` (required) | `string` |  |
| `prefix` (required) | `string` |  |
| `scopes` | `string[]` |  |
| `lastUsed` | `string` |  |
| `expires` | `string` |  |
| `now` | `string` |  |
| `state` | `'expiring' \| 'expired' \| 'revoked'` |  |
| `onRevoke` | `fn` |  |

## Example

```jsx
const now='2026-12-23T21:00:00'; return <div style={{padding:8}}><ApiTokenRow name="Backup script" prefix="rly_live_8f2" scopes={['read']} lastUsed="2026-12-23T03:00:00" now={now} expires="Mar 1"/><ApiTokenRow name="Laptop CLI" prefix="rly_live_c41" scopes={['read','approve']} state="expiring" lastUsed="2026-12-22T12:00:00" now={now} expires="tomorrow"/><ApiTokenRow name="Old server" prefix="rly_live_07a" scopes={['read']} state="revoked"/></div>
```
