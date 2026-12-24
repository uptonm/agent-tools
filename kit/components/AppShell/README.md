# AppShell

The page frame: sidebar on the lowest surface, content in a rounded frame beside it.

Use once, at the root. Put `Sidebar` in `sidebar`, `PageHeader` in `header`, `Tabs` or `FilterBar` in `toolbar`, and property cards in `rail`. Under 768px the sidebar hides; show `BottomTabBar` instead.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `sidebar` (required) | `node` | A Sidebar |
| `header` | `node` | A PageHeader |
| `toolbar` | `node` | Row under the header; wrap content in .ls-toolbar |
| `banner` | `node` | A Banner across the top of the frame |
| `rail` | `node` | Right column of cards, 340px |
| `height` | `string` | CSS height, default 100vh |
| `children` (required) | `node` | Page content; wrap in .ls-page for the standard gutter |

## Example

```jsx
const nav=[{items:[{id:'approvals',label:'Approvals',icon:'inbox',count:3},{id:'activity',label:'Activity',icon:'activity'}]},{title:'Workspace',items:[{id:'agents',label:'Agents',icon:'bot'},{id:'integrations',label:'Integrations',icon:'grid'},{id:'devices',label:'Devices',icon:'laptop'},{id:'home',label:'Home box',icon:'server'}]},{title:'Manage',items:[{id:'settings',label:'Settings',icon:'settings'}]}]; return <AppShell height="420px" sidebar={<Sidebar account={<AccountMenu workspace="Relay"/>} sections={nav} active="agents"/>} header={<PageHeader title="Agents" actions={<Button size="sm" icon="plus">New agent</Button>}/>} toolbar={<div className="ls-toolbar"><Tabs items={['All','Active','Paused']}/></div>} rail={<Card title="Summary"><DescriptionList labelWidth={80} items={[{label:'Active',value:'4'},{label:'Waiting',value:'1'}]}/></Card>}><div style={{padding:8}}><AgentRow name="Release notes" status="working" task="Drafting notes for 4.12"/><AgentRow name="Inbox triage" status="waiting" task="Wants to archive 38 messages"/></div></AppShell>
```
