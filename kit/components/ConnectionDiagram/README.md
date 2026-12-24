# ConnectionDiagram

How a request travels, and where it stops.

Three or four nodes. Each edge has a word, so state never rests on color.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `nodes` (required) | `{ title: string; detail?: string; icon: string; color?: string }[]` |  |
| `edges` (required) | `{ state: 'ok' \| 'slow' \| 'off' \| 'wait'; label: string }[]` |  |

## Example

```jsx
<div className="ls-demo col"><Card><ConnectionDiagram nodes={[{title:'Agent',detail:'Trip planner',icon:'bot'},{title:'Relay',detail:'relay.example',icon:'cloud',color:'var(--accent)'},{title:'Home box',detail:'192.168.1.20',icon:'server'},{title:'Calendar',detail:'dana@relay.example',icon:'calendar',color:'var(--info)'}]} edges={[{state:'ok',label:'12 ms'},{state:'slow',label:'840 ms'},{state:'off',label:'No answer'}]}/></Card></div>
```
