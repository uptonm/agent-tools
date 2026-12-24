# ActivityLogPage

Everything agents and people did, with filters.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
const days=[{label:'Today',items:[{actor:'Dana',icon:'check',tone:'success',text:<>approved <b>Send an email to 42 people</b></>,at:'2026-12-23T20:44:00'},{actor:'Release notes',bot:true,text:<>drafted the announcement for 4.12</>,at:'2026-12-23T20:40:00',detail:<span>“Relay 4.12 is out. Approvals now show the exact message before it sends.”</span>},{actor:'Invoice filer',icon:'alert',tone:'warning',text:<>stopped: Payments refused the request</>,at:'2026-12-23T18:00:00'},{actor:'Inbox triage',icon:'x',tone:'danger',text:<>was denied <b>Delete 210 messages</b></>,at:'2026-12-23T16:10:00'}]},{label:'Yesterday',items:[{actor:'Trip planner',bot:true,text:<>created <b>Dinner with Sam</b> in Calendar</>,at:'2026-12-22T19:02:00'},{actor:'Sam',icon:'link',text:<>linked a Repos account</>,at:'2026-12-22T14:30:00'},{actor:'Relay',icon:'refresh',text:<>updated the home box to 4.11.2</>,at:'2026-12-22T03:00:00'}]}]; return <Shell active="activity" header={<PageHeader title="Activity" actions={<Button size="sm" icon="download">Export</Button>}/>} toolbar={<div className="ls-toolbar"><div className="ls-grow"><FilterBar onSave={()=>{}} fields={[{label:'Agent',icon:'bot',options:['Release notes','Inbox triage']},{label:'App',icon:'grid',options:['Calendar','Mail']},{label:'Decision',icon:'check',options:['approved','denied']}]} defaultFilters={[{field:'App',op:'is not',value:'Calendar'}]}/></div></div>}><div className="ls-page"><div className="ls-stats" style={{marginBottom:24}}><StatTile label="Runs today" value="64" note="across 5 agents"/><StatTile label="Asked you" value="9" note="7 approved, 2 denied"/><StatTile label="Median wait" value="1m 48s" delta="20s" trend="down" note="faster"/></div><ActivityFeed days={days} now={now}/></div></Shell>
```
