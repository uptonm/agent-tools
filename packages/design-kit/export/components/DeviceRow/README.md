# DeviceRow

A signed-in device.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `name` (required) | `string` |  |
| `kind` | `'laptop' \| 'phone' \| 'tablet' \| 'monitor'` |  |
| `detail` | `string` |  |
| `current` | `boolean` |  |
| `trusted` | `boolean` |  |
| `lastSeen` | `string` |  |
| `now` | `string` |  |
| `onRemove` | `fn` |  |

## Example

```jsx
const now='2026-12-23T21:00:00'; return <div style={{padding:8}}><DeviceRow current name="Dana’s laptop" detail="Chrome on macOS, Boston"/><DeviceRow name="Dana’s phone" kind="phone" detail="Relay for iOS 4.12" lastSeen="2026-12-23T18:20:00" now={now}/><DeviceRow name="Living room tablet" kind="tablet" detail="Safari on iPadOS" trusted={false} lastSeen="2026-12-10T18:20:00" now={now}/></div>
```
