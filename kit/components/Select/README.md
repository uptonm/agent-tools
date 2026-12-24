# Select

Picks one option from a short list.

Up to about 10 options. Longer lists need `Combobox`; two to four short ones read better as `SegmentedControl` or `RadioGroup`.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `options` (required) | `(string \| { value: string; label: string; icon?: string; lead?: node; description?: string })[]` |  |
| `value` | `string` |  |
| `defaultValue` | `string` |  |
| `onChange` | `(value: string) => void` |  |
| `placeholder` | `string` |  |

## Example

```jsx
<div className="ls-demo" style={{minHeight:230,alignItems:'flex-start'}}><div style={{width:240}}><Select aria-label="Status" defaultOpen defaultValue="progress" options={['backlog','todo','progress','review','done'].map(s=>({value:s,label:statusLabels[s],lead:<StatusIcon status={s}/>}))}/></div></div>
```
