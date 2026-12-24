# ListRow

One item in a list: 40px on one line, 57px with a subtitle.

Lead with a status or avatar, trail with metadata. Give it `onClick` or `href` when it opens something. Don’t put buttons inside a clickable row; use `AgentRow` or `actions` on a static one.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `lead` | `node` |  |
| `id` | `string` | Short identifier |
| `title` (required) | `node` |  |
| `subtitle` | `node` |  |
| `trail` | `node` |  |
| `actions` | `node` |  |
| `selected` | `boolean` |  |
| `unread` | `boolean` |  |
| `onClick` | `fn` |  |
| `href` | `string` |  |

## Example

```jsx
<div className="ls-demo col" style={{gap:2,padding:8}}><ListRow onClick={()=>{}} selected lead={<StatusIcon status="progress"/>} id="RLY-142" title="Refresh trip state after reconnect" trail={<><Tag small color="var(--danger)">Bug</Tag><Avatar name="Dana Ortiz"/><Timestamp>4m</Timestamp></>}/><ListRow onClick={()=>{}} lead={<StatusIcon status="todo"/>} id="RLY-139" title="Ignore double taps on the book button" trail={<><Avatar name="Sam Lee"/><Timestamp>1h</Timestamp></>}/><ListRow onClick={()=>{}} unread lead={<Avatar name="Inbox triage" bot size={28}/>} title="Inbox triage wants to archive 38 messages" subtitle="All are newsletters older than 90 days" trail={<Timestamp>8m</Timestamp>}/></div>
```
