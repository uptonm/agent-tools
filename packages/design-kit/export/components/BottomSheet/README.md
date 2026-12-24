# BottomSheet

A dialog or menu for phones. It floats just off the bottom edge and drags down to close.

Use under 768px in place of `Dialog`, `SidePanel` and long menus. Make the title say what is being decided, with the agent or app as the `description`. Put facts in a `SheetGroup` holding a `DescriptionList`; pass `items` for a list of actions or choices, with `sep` to start a new group. Two footer buttons at most, both `touch` and `block`, primary on the right. Drag, the scrim, Escape and the close button all call `onClose`.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `open` | `boolean` |  |
| `onClose` | `fn` |  |
| `title` (required) | `string` |  |
| `description` | `node` |  |
| `lead` | `node` | Avatar or AppIconTile, 40px |
| `items` | `MenuEntry[]` | Action or choice rows; checked makes them single choice |
| `footer` | `node` |  |
| `contained` | `boolean` | Draws it inside a mockup |
| `children` | `node` |  |

## Example

```jsx
const Phone=({children})=><div className="ls-stage" style={{width:390,height:600,flex:'none',borderRadius:40,boxShadow:'0 0 0 var(--hairline) var(--border-strong)',display:'flex',flexDirection:'column'}}><div style={{height:20}}/><PageHeader title="Approvals" actions={<IconButton icon="filter" label="Filter"/>}/><div style={{padding:8,flex:1}}><GroupedList groups={[{title:'Waiting',count:3,children:<>{[['Inbox triage','Archive 38 messages'],['Release notes','Send an email to 42 people'],['Trip planner','Create an event with 3 guests']].map(([a,t])=><ListRow key={a} onClick={()=>{}} unread lead={<Avatar name={a} bot size={28}/>} title={t} subtitle={a}/>)}</>},{title:'Decided today',count:2,children:<><ListRow onClick={()=>{}} lead={<Avatar name="Release notes" bot size={28}/>} title="Tag release 4.12" subtitle="Approved by Dana"/><ListRow onClick={()=>{}} lead={<Avatar name="Trip sync" bot size={28}/>} title="Change a file in rider-app" subtitle="Approved by Dana"/></>}]}/></div><BottomTabBar active="approvals" items={[{id:'approvals',label:'Approvals',icon:'inbox',count:3},{id:'agents',label:'Agents',icon:'bot'},{id:'activity',label:'Activity',icon:'activity'}]}/>{children}</div>;
return <div className="ls-demo" style={{justifyContent:'center',gap:48,padding:20,flexWrap:'nowrap'}}><Phone><BottomSheet contained onClose={()=>{}} lead={<Avatar name="Inbox triage" bot size={40}/>} title="Archive 38 messages?" description="Inbox triage" footer={<><Button size="touch" block>Deny</Button><Button size="touch" block variant="primary">Approve</Button></>}><p>All are newsletters older than 90 days that you never opened.</p><SheetGroup><DescriptionList items={[{label:'From',value:'12 senders'},{label:'Account',value:'dana@relay.example'},{label:'Undo',value:'For 30 days'}]}/></SheetGroup></BottomSheet></Phone><Phone><BottomSheet contained onClose={()=>{}} lead={<Avatar name="Inbox triage" bot size={40}/>} title="Inbox triage" description="Waiting on you" items={[{label:'Pause agent',icon:'pause'},{label:'Change permissions',icon:'shield',end:'5 rules'},{label:'View activity',icon:'activity'},{label:'Copy link',icon:'link'},'sep',{label:'Delete agent',icon:'trash',danger:true}]}/></Phone></div>
```
