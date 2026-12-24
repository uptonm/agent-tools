# Sidebar

Primary navigation with collapsible sections and counts.

Keep the first section untitled and short. Counts mean “needs you”, not “how many exist”.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `account` (required) | `node` | An AccountMenu |
| `actions` | `node` | IconButtons beside the account, such as search |
| `sections` (required) | `{ title?: string; items: SidebarItemProps[] }[]` | Items take id, label, icon, count, nested, href |
| `active` | `string` | id of the current page |
| `onNavigate` | `(id: string) => void` |  |
| `footer` | `node` |  |

## Example

```jsx
const [a,set]=useState('agents');const nav=[{items:[{id:'approvals',label:'Approvals',icon:'inbox',count:3},{id:'activity',label:'Activity',icon:'activity'}]},{title:'Workspace',items:[{id:'agents',label:'Agents',icon:'bot'},{id:'integrations',label:'Integrations',icon:'grid'},{id:'devices',label:'Devices',icon:'laptop'},{id:'home',label:'Home box',icon:'server'}]},{title:'Manage',items:[{id:'settings',label:'Settings',icon:'settings'}]}]; return <div style={{height:440,display:'flex'}}><Sidebar active={a} onNavigate={set} account={<AccountMenu workspace="Relay"/>} actions={<><IconButton icon="search" label="Search"/><IconButton icon="edit" label="New request" variant="secondary"/></>} sections={nav}/></div>
```
