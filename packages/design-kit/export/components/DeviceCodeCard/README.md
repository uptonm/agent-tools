# DeviceCodeCard

Links a terminal, TV or app by the code it shows.

The browser half of the OAuth device flow (RFC 8628). Follow it with `ConsentScreen`. When the link already carries the code, as from a QR code, pass `code`: people then compare instead of typing. Never skip that check, because sending someone a ready-made link is how these codes are stolen. The letters leave out vowels and look-alikes.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `user` (required) | `string` | Account the device will be linked to |
| `code` | `string` | From the link. Switches to comparing |
| `groups` | `number[]` | [4, 4] by default |
| `chars` | `string` |  |
| `onSubmit` | `(code: string) => void` |  |
| `onReject` | `fn` | The codes don’t match |
| `onSwitch` | `fn` | Use another account |
| `busy` | `boolean` |  |
| `error` | `string` |  |
| `defaultCode` | `string` |  |
| `autoFocus` | `boolean` | Set it on a real page |
| `caret` | `boolean` | For mockups |

## Example

```jsx
<div className="ls-demo" style={{background:'var(--bg-base)',flexWrap:'nowrap',alignItems:'flex-start',gap:16}}><DeviceCodeCard user="dana@relay.example" defaultCode="BDWPH" caret/><DeviceCodeCard user="dana@relay.example" code="BDWPHQPK"/></div>
```
