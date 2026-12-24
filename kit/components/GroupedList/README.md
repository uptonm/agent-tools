# GroupedList

Rows under collapsible headings with counts.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `groups` (required) | `{ title: string; count?: number; icon?: string; lead?: node; defaultOpen?: boolean; children: node }[]` |  |

## Example

```jsx
<div style={{padding:8}}><GroupedList groups={[{title:'In review',count:1,lead:<StatusIcon status="review"/>,children:<ListRow onClick={()=>{}} lead={<PriorityIcon level={2}/>} title="Refresh trip state after reconnect" trail={<DiffStat add={18} del={11}/>}/>},{title:'Todo',count:2,lead:<StatusIcon status="todo"/>,children:<><ListRow onClick={()=>{}} lead={<PriorityIcon level={1}/>} title="Load visible map tiles first" trail={<Timestamp>8h</Timestamp>}/><ListRow onClick={()=>{}} lead={<PriorityIcon level={4}/>} title="Truncate long titles on small phones" trail={<Timestamp>2d</Timestamp>}/></>},{title:'Done',count:6,defaultOpen:false,lead:<StatusIcon status="done"/>,children:<ListRow title="Six finished items"/>}]}/></div>
```
