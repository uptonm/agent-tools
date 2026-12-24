# AgentDetailPage

One agent: its instructions, current run and settings.

Keep the composer under the newest step, so people can steer a run while they watch it.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell active="agents" header={<PageHeader breadcrumb={<Breadcrumb items={[{label:'Agents',icon:'bot'},{label:'Trip sync'}]}/>} meta={<IconButton size="sm" icon="star" label="Add to favorites"/>} actions={<><Button size="sm" icon="pause">Pause</Button><IconButton size="sm" icon="more" label="More"/></>}/>} toolbar={<div className="ls-toolbar"><Tabs items={['Run','Instructions','Permissions','History']}/></div>} rail={<><Card title="Properties"><DescriptionList labelWidth={80} items={[{label:'Status',value:<StatusIndicator busy>Working</StatusIndicator>},{label:'Owner',value:<><Avatar name="Dana Ortiz" size={16}/>Dana Ortiz</>,onClick:()=>{}},{label:'Runs on',value:'Home box',icon:'server',onClick:()=>{}},{label:'Limit',value:'$5 a run',onClick:()=>{}}]}/></Card><Card title="Can use"><div className="ls-row" style={{flexWrap:'wrap',gap:4}}><Tag icon="branch" filled>rider-app</Tag><Tag icon="file" filled>Docs</Tag></div></Card></>}><div className="ls-page" style={{paddingBottom:24}}><h1>Refresh trip state after reconnect</h1><p className="ls-lead">Fetch the latest trip before live updates resume. Keep the map where it is.</p><ul className="ls-feed"><ActivityRow actor="Trip sync" bot at="2026-12-23T20:51:00" now={now}>read <b>useTripSync.ts</b> and 4 other files</ActivityRow><ActivityRow actor="Trip sync" bot at="2026-12-23T20:56:00" now={now}>changed 1 file</ActivityRow></ul><div style={{margin:'8px 0 20px'}}><DiffView file="useTripSync.ts" path="client/src/sync" patch={"@@ -27,3 +27,4 @@\n-  socket.on(\"reconnect\", () => {\n-    setTrip(cache.read(tripId));\n+  socket.on(\"reconnect\", async () => {\n+    const trip = await fetchTrip(tripId);\n+    setTrip(trip);\n   });"}/></div><Composer running mentions={[{label:'rider-app',icon:'branch',kind:'Repo'}]} placeholder="Steer this run" pickers={[{label:'Model',value:'Balanced',icon:'bot',items:[{label:'Balanced',checked:true},{label:'Thorough'}]}]}/></div></Shell>
```
