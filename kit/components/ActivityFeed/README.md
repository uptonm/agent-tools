# ActivityFeed

What happened, newest first, split by day.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `days` (required) | `{ label: string; items: ActivityRowProps[] }[]` | Each item’s text goes in `text` |
| `now` | `string` |  |
| `label` | `string` |  |

## Example

```jsx
const now='2026-12-23T21:00:00';const days=[{label:'Today',items:[{actor:'Dana',icon:'check',tone:'success',text:<>approved <b>Send an email to 42 people</b></>,at:'2026-12-23T20:44:00'},{actor:'Release notes',bot:true,text:<>drafted the announcement for 4.12</>,at:'2026-12-23T20:40:00',detail:<span>“Relay 4.12 is out. Approvals now show the exact message before it sends.”</span>},{actor:'Inbox triage',icon:'x',tone:'danger',text:<>was denied <b>Delete 210 messages</b></>,at:'2026-12-23T16:10:00'}]},{label:'Yesterday',items:[{actor:'Trip planner',bot:true,text:<>created <b>Dinner with Sam</b> in Calendar</>,at:'2026-12-22T19:02:00'},{actor:'Relay',icon:'refresh',text:<>updated the home box to 4.11.2</>,at:'2026-12-22T03:00:00'}]}]; return <div className="ls-demo col"><ActivityFeed days={days} now={now}/></div>
```
