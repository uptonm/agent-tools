# CodeInput

Boxes for a short code: from an email, or shown on another device.

There is one real input under the boxes, so pasting, autofill from Mail and Messages, and screen readers all work. `onComplete` runs on the last character and again on Enter. Spaces, dashes and anything outside `chars` are dropped. While `busy` it keeps focus. When `invalid` arrives on a full code, all of it is selected, so the next key starts over. Set `autoFocus` when the code is the only thing on the page.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `groups` | `number[]` | How the boxes split. [3, 3] by default |
| `chars` | `string` | Characters it accepts. Digits by default, which opens the number pad |
| `label` | `string` | For screen readers |
| `value` | `string` |  |
| `defaultValue` | `string` |  |
| `onChange` | `(code: string) => void` |  |
| `onComplete` | `(code: string) => void` |  |
| `invalid` | `boolean` |  |
| `busy` | `boolean` | The code is being checked |
| `done` | `boolean` |  |
| `readOnly` | `boolean` | Shows a code instead of asking for one |
| `autoFocus` | `boolean` |  |
| `caret` | `boolean` | Draws the caret without focus, for mockups |

## Example

```jsx
const L='BCDFGHJKLMNPQRSTVWXZ',R=({l,children})=><div style={{width:376}}><div className="ls-muted" style={{marginBottom:8}}>{l}</div>{children}</div>;
return <div className="ls-demo" style={{gap:'24px 48px',background:'var(--bg-panel)',justifyContent:'center'}}><R l="Try it"><CodeInput label="6-digit code"/></R><R l="Partly typed"><CodeInput defaultValue="481" caret/></R><R l="Wrong"><CodeInput defaultValue="481920" invalid/></R><R l="Accepted"><CodeInput defaultValue="481902" done/></R><R l="Device code"><CodeInput label="Device code" groups={[4,4]} chars={L} defaultValue="BDWPHQ" caret/></R><R l="Read only"><CodeInput label="Device code" groups={[4,4]} chars={L} value="BDWPHQPK" readOnly/></R></div>
```
