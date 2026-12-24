# Tabs

Pill tabs that switch views of one thing.

Two to six tabs, one or two words each. Arrow keys move between them. For choosing a value in a form, use `SegmentedControl`.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `items` (required) | `(string \| { id: string; label: string; icon?: string; count?: number })[]` |  |
| `value` | `string` |  |
| `defaultValue` | `string` |  |
| `onChange` | `(id: string) => void` |  |
| `label` | `string` | Accessible name |

## Example

```jsx
<div className="ls-demo"><Tabs label="Agent" items={[{id:'o',label:'Overview'},{id:'a',label:'Activity'},{id:'p',label:'Permissions',count:12},{id:'s',label:'Settings'}]}/></div>
```
