# DataTable

Sortable, selectable rows for comparing values.

Right-align numbers. Use `ListRow` when people read one item at a time.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `columns` (required) | `{ key: string; label: string; align?: 'right'; width?: number; sortable?: boolean; sortValue?: (row) => any; render?: (row) => node }[]` |  |
| `rows` (required) | `object[]` |  |
| `rowKey` | `string` |  |
| `selectable` | `boolean` |  |
| `selected` | `string[]` |  |
| `onSelect` | `(keys: string[]) => void` |  |
| `defaultSort` | `{ key: string; dir: 'asc' \| 'desc' }` |  |
| `caption` | `string` |  |
| `empty` | `node` |  |

## Example

```jsx
<div className="ls-demo col"><DataTable caption="Agent usage" selectable defaultSelected={['b']} defaultSort={{key:'runs',dir:'desc'}} columns={[{key:'name',label:'Agent',sortable:true},{key:'status',label:'Status',render:r=><StatusIndicator tone={r.tone}>{r.status}</StatusIndicator>},{key:'runs',label:'Runs',align:'right',sortable:true},{key:'cost',label:'Cost',align:'right',sortable:true,render:r=>'$'+r.cost.toFixed(2)}]} rows={[{id:'a',name:'Release notes',tone:'success',status:'Active',runs:48,cost:3.2},{id:'b',name:'Inbox triage',tone:'warning',status:'Waiting',runs:212,cost:11.05},{id:'c',name:'Invoice filer',tone:'neutral',status:'Paused',runs:9,cost:.84}]}/></div>
```
