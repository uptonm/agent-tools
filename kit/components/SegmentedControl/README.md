# SegmentedControl

Two to four short options in one pill.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `label` (required) | `string` |  |
| `options` (required) | `(string \| { value: string; label: string; icon?: string; iconOnly?: boolean })[]` |  |
| `value` | `string` |  |
| `defaultValue` | `string` |  |
| `onChange` | `(value: string) => void` |  |

## Example

```jsx
<div className="ls-demo"><SegmentedControl label="Access" defaultValue="Ask" options={['Allow','Ask','Block']}/><SegmentedControl label="Layout" defaultValue="list" options={[{value:'list',label:'List',icon:'rows',iconOnly:true},{value:'board',label:'Board',icon:'columns',iconOnly:true}]}/></div>
```
