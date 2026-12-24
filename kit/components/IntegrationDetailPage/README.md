# IntegrationDetailPage

One integration: its account, permissions and recent use.

Permissions are the page. Everything else goes in the rail.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell active="integrations" header={<PageHeader breadcrumb={<Breadcrumb items={[{label:'Integrations',icon:'grid'},{label:'Calendar'}]}/>} actions={<IconButton icon="link" label="Copy link"/>}/>} toolbar={<div className="ls-toolbar"><Tabs items={['Permissions','Activity','Settings']}/></div>} rail={<><Card title="Connection"><DescriptionList labelWidth={80} items={[{label:'Status',value:<ConnectionStatus compact status="connected"/>},{label:'Account',value:'dana@relay.example'},{label:'Linked',value:'Dec 2, 2026'},{label:'Checked',value:'2 min ago'}]}/></Card><Card flush title="Agents using it">{['Trip planner','Inbox triage','Release notes'].map(a=><ListRow key={a} onClick={()=>{}} lead={<Avatar name={a} bot size={20}/>} title={a}/>)}</Card></>}><div className="ls-page"><IntegrationDetailHeader {...C.cal} description="Read, create and move events." status="connected" actions={<Button variant="danger">Disconnect</Button>}/><div style={{height:32}}/><SectionHeader title="Permissions" description="What each agent can do without asking you."/><PermissionMatrix columns={[{id:'t',label:'Trip planner'},{id:'i',label:'Inbox triage'}]} groups={[{label:'Read',actions:[{id:'list',label:'See events'},{id:'free',label:'See free time'}]},{label:'Change',actions:[{id:'create',label:'Create events',help:'Sends invites'},{id:'move',label:'Move events'},{id:'delete',label:'Delete events'}]}]} defaultValue={{list:{t:'allow',i:'allow'},free:{t:'allow',i:'allow'},create:{t:'ask'},move:{t:'ask'}}}/></div></Shell>
```
