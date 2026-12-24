# DropdownMenu

Actions or choices that open from a button.

Arrow keys, Home, End and Enter work. Put destructive items last, after a `sep`. Add `search` past about 8 items.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `trigger` (required) | `element` | A Button or IconButton |
| `items` (required) | `({ label: string; icon?: string; lead?: node; kbd?: string; description?: string; checked?: boolean; danger?: boolean; disabled?: boolean; onSelect?: fn } \| 'sep' \| { heading: string })[]` |  |
| `search` | `string` | Placeholder; adds a filter field |
| `align` | `'end'` |  |
| `side` | `'top'` |  |
| `width` | `number` |  |
| `defaultOpen` | `boolean` |  |

## Example

```jsx
<div className="ls-demo" style={{minHeight:300,alignItems:'flex-start',gap:260}}><DropdownMenu defaultOpen width={230} trigger={<Button icon="more" aria-label="Agent actions"/>} items={[{label:'Rename',icon:'pencil',kbd:'R'},{label:'Pause',icon:'pause',kbd:'P'},{label:'Copy link',icon:'link',kbd:'⌘ L'},'sep',{label:'Delete agent',icon:'trash',danger:true}]}/><DropdownMenu defaultOpen width={250} search="Change status…" trigger={<Button>Status</Button>} items={['backlog','todo','progress','review','done'].map((s,i)=>({label:statusLabels[s],lead:<StatusIcon status={s}/>,checked:s==='progress',kbd:String(i+1)}))}/></div>
```
