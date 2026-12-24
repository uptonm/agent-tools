# DescriptionList

Labels and values, as in a properties panel.

Give an item `onClick` to make its value a pill that opens an editor.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `items` (required) | `{ label: string; value: node; icon?: string; onClick?: fn }[]` |  |
| `labelWidth` | `number` |  |

## Example

```jsx
<div className="ls-demo"><div style={{width:340}}><Card title="Properties"><DescriptionList labelWidth={88} items={[{label:'Status',value:<><StatusIcon status="progress"/>In progress</>,onClick:()=>{}},{label:'Priority',value:<><PriorityIcon level={2}/>High</>,onClick:()=>{}},{label:'Owner',value:<><Avatar name="Dana Ortiz" size={16}/>Dana Ortiz</>,onClick:()=>{}},{label:'Created',value:'Dec 14, 2026'}]}/></Card></div></div>
```
