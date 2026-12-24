# IntegrationsPage

Browse, search and connect apps.

Connected apps come first. Problems show on the card, with the fix.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell active="integrations" header={<PageHeader title="Integrations" actions={<Button size="sm" icon="plus">Add custom</Button>}/>} toolbar={<div className="ls-toolbar"><Tabs items={[{id:'all',label:'All'},{id:'on',label:'Connected',count:3},{id:'dev',label:'Developer'}]}/><div className="a" style={{width:240}}><SearchField placeholder="Search integrations" kbd="/"/></div></div>}><div className="ls-page wide"><SectionHeader title="Connected" count={3}/><IntegrationGrid items={[{...C.cal,description:'Read and create events.',status:'connected',account:'3 agents'},{...C.repo,description:'Open and review pull requests.',status:'connected',account:'1 agent'},{...C.mail,description:'Search, draft and send.',status:'error'}]}/><div style={{height:32}}/><SectionHeader title="Available" description="Connecting an app gives no agent access until you choose."/><IntegrationGrid items={[{...C.file,description:'Find and share documents.'},{...C.pay,description:'Look up invoices and refunds.'},{...C.msg,description:'Post to channels you choose.'},{name:'Home',icon:'home',color:'var(--orange)',description:'Lights, locks and climate.',badge:'New'},{name:'Notes',icon:'file',color:'var(--text-muted)',description:'Read and append to notes.'},{name:'Database',icon:'database',color:'var(--teal)',description:'Run read-only queries.'}]}/></div></Shell>
```
