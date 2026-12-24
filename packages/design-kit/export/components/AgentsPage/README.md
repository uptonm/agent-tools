# AgentsPage

Every agent, with the ones waiting on you first.

Group by state, not name. Empty groups disappear.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell active="agents" header={<PageHeader title="Agents" actions={<Button size="sm" variant="primary" icon="plus">New agent</Button>}/>} toolbar={<div className="ls-toolbar"><Tabs items={[{id:'a',label:'All',count:6},{id:'m',label:'Mine'},{id:'s',label:'Shared'}]}/><div className="a"><IconButton icon="filter" label="Filter"/><IconButton icon="sliders" label="Display"/></div></div>}><div style={{padding:8}}><GroupedList groups={[{title:'Waiting on you',count:1,icon:'inbox',children:<AgentRow name="Inbox triage" status="waiting" task="Wants to archive 38 messages" tools={[C.mail]} lastSeen="2026-12-23T20:52:00" now={now}/>},{title:'Working',count:2,icon:'play',children:<><AgentRow name="Release notes" status="working" task="Drafting notes for 4.12" tools={[C.repo,C.mail]}/><AgentRow name="Trip sync" status="working" task="Running tests on rider-app" tools={[C.repo]}/></>},{title:'Idle',count:2,icon:'circle',children:<><AgentRow name="Trip planner" status="idle" task="Next run Friday, 9:00 AM" tools={[C.cal,C.mail]} lastSeen="2026-12-22T19:02:00" now={now}/><AgentRow name="House manager" status="idle" task="Runs when you leave home" tools={[{name:'Home',icon:'home',color:'var(--orange)'}]} lastSeen="2026-12-23T08:10:00" now={now}/></>},{title:'Failed',count:1,icon:'alert',children:<AgentRow name="Invoice filer" status="failed" task="Payments refused the request" tools={[C.pay]} lastSeen="2026-12-23T18:00:00" now={now}/>}]}/></div></Shell>
```
