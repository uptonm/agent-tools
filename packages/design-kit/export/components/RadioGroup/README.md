# RadioGroup

One choice from a few, all visible.

Use `cards` when each option needs a sentence.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `label` (required) | `string` |  |
| `options` (required) | `(string \| { value: string; label: string; help?: string; disabled?: boolean })[]` |  |
| `value` | `string` |  |
| `defaultValue` | `string` |  |
| `onChange` | `(value: string) => void` |  |
| `cards` | `boolean` |  |

## Example

```jsx
<div className="ls-demo" style={{alignItems:'flex-start',gap:48}}><RadioGroup label="Expiry" defaultValue="30" options={[{value:'7',label:'7 days'},{value:'30',label:'30 days'},{value:'never',label:'Never'}]}/><div style={{width:320}}><RadioGroup cards label="Approval" defaultValue="ask" options={[{value:'ask',label:'Ask every time',help:'You approve each send.'},{value:'known',label:'Ask for new recipients',help:'People you have written to before go through.'}]}/></div></div>
```
