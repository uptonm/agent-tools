# HomeBoxPage

The box at home: is it up, what runs on it, what it can see.

The diagram answers “where does it break” before any table does.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell active="home" banner={<Banner tone="info" actions={<Button size="sm">Install at 3 AM</Button>}>Relay 4.12 is ready for this box.</Banner>} header={<PageHeader title="Home box" actions={<><Button size="sm" icon="refresh">Restart</Button><IconButton size="sm" icon="more" label="More"/></>}/>} rail={<><Card title="This box"><DescriptionList labelWidth={80} items={[{label:'Address',value:<InlineCode>192.168.1.20</InlineCode>},{label:'Version',value:'4.11.2'},{label:'Up for',value:'19 days'}]}/></Card><Card title="Storage"><ProgressBar label="Used" value={41} detail="210 of 512 GB"/></Card></>}><div className="ls-page"><h1>Hallway box</h1><p className="ls-lead">Runs your agents and keeps app sign-ins at home.</p><Card title="Connection"><div style={{padding:'8px 0'}}><ConnectionDiagram nodes={[{title:'Relay',detail:'relay.example',icon:'cloud',color:'var(--accent)'},{title:'Hallway box',detail:'192.168.1.20',icon:'server'},{title:'Your apps',detail:'6 connected',icon:'grid',color:'var(--teal)'}]} edges={[{state:'ok',label:'18 ms'},{state:'ok',label:'All answering'}]}/></div></Card><div style={{height:20}}/><DiscoveryResults defaultSelected={['a']} items={[{id:'a',name:'Media server',detail:'192.168.1.31, port 8096',icon:'play',color:'var(--accent)',match:'Ready to add'},{id:'b',name:'Network storage',detail:'192.168.1.12, SMB',icon:'drive'},{id:'c',name:'Thermostat',detail:'192.168.1.44',icon:'thermostat',color:'var(--orange)',known:true}]}/></div></Shell>
```
