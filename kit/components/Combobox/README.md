# Combobox

Searchable list for one or many values.

Backspace in an empty field removes the last chip. Pass `onCreate` to let people add what is missing.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `options` (required) | `(string \| { value: string; label: string; icon?: string; lead?: node })[]` |  |
| `multiple` | `boolean` |  |
| `value` | `string \| string[]` |  |
| `onChange` | `(value: string \| string[]) => void` |  |
| `onCreate` | `(query: string) => void` |  |
| `placeholder` | `string` |  |

## Example

```jsx
<div className="ls-demo" style={{minHeight:270,alignItems:'flex-start'}}><div style={{width:340}}><Combobox aria-label="Tools" multiple defaultOpen defaultValue={['cal','mail']} onCreate={()=>{}} options={[{value:'cal',label:'Calendar',icon:'calendar'},{value:'mail',label:'Mail',icon:'mail'},{value:'files',label:'Files',icon:'folder'},{value:'repos',label:'Repos',icon:'branch'},{value:'pay',label:'Payments',icon:'card'}]}/></div></div>
```
