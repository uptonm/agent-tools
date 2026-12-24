# ButtonGroup

Joins related buttons, or a button and its menu.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `label` | `string` | Accessible name |
| `children` (required) | `node` | Buttons, or a DropdownMenu as the last child |

## Example

```jsx
<div className="ls-demo"><ButtonGroup label="Run"><Button icon="play">Run now</Button><DropdownMenu trigger={<Button icon="chevron-down" aria-label="Run options"/>} items={[{label:'Run in an hour',icon:'clock'},{label:'Edit schedule',icon:'calendar'}]}/></ButtonGroup><ButtonGroup label="History"><Button icon="arrow-left" aria-label="Back"/><Button icon="arrow-right" aria-label="Forward"/></ButtonGroup></div>
```
