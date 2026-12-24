# ApprovalsInboxPage

Requests waiting for you, soonest to expire first.

The list and the request sit side by side, so approving several takes no page changes. On phones, open the request on its own page.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell active="approvals" header={<PageHeader title="Approvals" actions={<IconButton icon="filter" label="Filter"/>}/>}><div className="ls-split"><div><GroupedList groups={[{title:'Waiting',count:3,children:<><ListRow onClick={()=>{}} selected unread lead={<Avatar name="Release notes" bot size={28}/>} title="Email 42 people" subtitle="Release notes" trail={<CountdownLabel paused prefix="" seconds={272}/>}/><ListRow onClick={()=>{}} unread lead={<Avatar name="Inbox triage" bot size={28}/>} title="Archive 38 messages" subtitle="Inbox triage" trail={<CountdownLabel paused prefix="" seconds={2640}/>}/><ListRow onClick={()=>{}} unread lead={<Avatar name="Trip planner" bot size={28}/>} title="Create an event with 3 guests" subtitle="Trip planner" trail={<CountdownLabel paused prefix="" seconds={7800}/>}/></>},{title:'Decided today',count:2,children:<><ListRow onClick={()=>{}} lead={<Avatar name="Release notes" bot size={28}/>} title="Tag release 4.12" subtitle="Approved by Dana"/><ListRow onClick={()=>{}} lead={<Avatar name="Inbox triage" bot size={28}/>} title="Delete 210 messages" subtitle="Denied by Dana"/></>}]}/></div><div style={{maxWidth:720}}><ApprovalDetail agent="Release notes" title="Send an email to 42 people" reason="The 4.12 release was merged and you asked for an announcement." risk="medium" paused seconds={272} details={[{label:'To',value:'team@relay.example'},{label:'From',value:'dana@relay.example'},{label:'Subject',value:'Relay 4.12 is out'}]} payload={<Card title="Message" actions={<Button size="sm" variant="ghost" icon="pencil">Edit</Button>}><p style={{margin:0,fontSize:15,lineHeight:'24px'}}>Relay 4.12 is out. Approvals now show the exact message before it sends, and you can edit it first.</p></Card>} riskNote="It goes to people outside this workspace, and email can’t be unsent." remember={[{label:'Always allow for this list'},{label:'Allow for 1 hour'}]}/></div></div></Shell>
```
