# CountdownLabel

Time left before something expires.

Turns amber under 5 minutes and red under 1. The words carry the meaning.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `seconds` | `number` |  |
| `expiresAt` | `string` |  |
| `prefix` | `string` |  |
| `paused` | `boolean` |  |
| `onExpire` | `fn` |  |

## Example

```jsx
<div className="ls-demo" style={{gap:24}}><CountdownLabel paused seconds={8100}/><CountdownLabel seconds={272}/><CountdownLabel paused seconds={41}/><CountdownLabel paused seconds={0}/></div>
```
