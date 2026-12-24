# EmailCodeCard

Asks for the code that was just emailed.

It submits itself on the last digit, so there is no button. Always show the address, because a typo there is the usual reason nothing arrives. Say how many tries are left. Codes should last 10 minutes, work once, and stop after 5 wrong tries. Don’t reveal whether an address has an account.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `email` (required) | `string` |  |
| `groups` | `number[]` |  |
| `onSubmit` | `(code: string) => void` |  |
| `onResend` | `fn` |  |
| `onChangeEmail` | `fn` |  |
| `resendIn` | `number` | Seconds before a new code can be sent. 30 by default |
| `busy` | `boolean` |  |
| `done` | `boolean` |  |
| `error` | `string` | Hides again once the code is edited |
| `defaultCode` | `string` |  |
| `autoFocus` | `boolean` | Set it on a real page |
| `caret` | `boolean` | For mockups |

## Example

```jsx
<div className="ls-demo" style={{background:'var(--bg-base)',flexWrap:'nowrap',alignItems:'flex-start',gap:16}}><EmailCodeCard email="dana@relay.example" defaultCode="481" caret/><EmailCodeCard email="dana@relay.example" defaultCode="481920" resendIn={0} error="That code isn’t right. 3 tries left."/></div>
```
