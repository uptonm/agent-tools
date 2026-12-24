# BottomTabBar

Primary navigation on phones: three to five destinations, 44px targets.

Replaces the sidebar under 768px. Label every tab.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `items` (required) | `{ id: string; label: string; icon: string; count?: number }[]` |  |
| `active` (required) | `string` |  |
| `onChange` | `(id: string) => void` |  |

## Example

```jsx
const [a,set]=useState('approvals'); return <div style={{maxWidth:390}}><BottomTabBar active={a} onChange={set} items={[{id:'approvals',label:'Approvals',icon:'inbox',count:3},{id:'agents',label:'Agents',icon:'bot'},{id:'integrations',label:'Apps',icon:'grid'},{id:'activity',label:'Activity',icon:'activity'},{id:'settings',label:'Settings',icon:'settings'}]}/></div>
```
