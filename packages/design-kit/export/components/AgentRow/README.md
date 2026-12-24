# AgentRow

One agent: what it is doing, which apps it uses, and its state.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `name` (required) | `string` |  |
| `status` | `'working' \| 'waiting' \| 'idle' \| 'paused' \| 'failed'` |  |
| `task` | `string` |  |
| `icon` | `string` |  |
| `tools` | `{ name: string; icon: string; color?: string }[]` |  |
| `lastSeen` | `string` |  |
| `onClick` | `fn` |  |
| `menu` | `MenuEntry[]` |  |

## Example

```jsx
const now='2026-12-23T21:00:00'; const c={name:'Calendar',icon:'calendar',color:'var(--info)'},m={name:'Mail',icon:'mail',color:'var(--danger)'},r={name:'Repos',icon:'branch',color:'var(--violet)'}; return <div style={{padding:8}}><AgentRow name="Release notes" status="working" task="Drafting notes for 4.12" tools={[r,m]} menu={[{label:'Pause',icon:'pause'}]}/><AgentRow name="Inbox triage" status="waiting" task="Wants to archive 38 messages" tools={[m]} lastSeen="2026-12-23T20:52:00" now={now} menu={[{label:'Pause',icon:'pause'}]}/><AgentRow name="Trip planner" status="paused" task="Paused by Dana" tools={[c,m]} lastSeen="2026-12-21T09:00:00" now={now} menu={[{label:'Resume',icon:'play'}]}/><AgentRow name="Invoice filer" status="failed" task="Payments refused the request" lastSeen="2026-12-23T18:00:00" now={now} menu={[{label:'Try again',icon:'refresh'}]}/></div>
```
