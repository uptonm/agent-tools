# SidePanel

Details beside the page they came from.

Set `modal={false}` to keep the page usable while it is open.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `open` | `boolean` |  |
| `onClose` | `fn` |  |
| `title` (required) | `node` |  |
| `actions` | `node` |  |
| `footer` | `node` |  |
| `modal` | `boolean` |  |
| `width` | `number` |  |
| `contained` | `boolean` |  |
| `children` (required) | `node` |  |

## Example

```jsx
<div className="ls-stage" style={{height:380}}><SidePanel contained title="Calendar request" onClose={()=>{}} actions={<IconButton icon="external" label="Open full page"/>} footer={<><Button>Deny</Button><Button variant="primary">Approve</Button></>}><DescriptionList items={[{label:'Agent',value:'Trip planner'},{label:'Action',value:'Create event'},{label:'Title',value:'Dinner with Sam'},{label:'When',value:'Dec 29, 7:00 PM'}]}/></SidePanel></div>
```
