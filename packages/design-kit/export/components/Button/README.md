# Button

Runs an action. Covers primary, secondary, ghost and destructive.

`secondary` is the default. Use one `primary` per view, for the thing the page is for. `ghost` is for toolbars and quiet actions. `danger` is the first click of a destructive action; `danger-solid` is only the last one, inside `ConfirmDialog`. Verb first, sentence case. Sizes: `md` 28px on pages, `sm` 24px inside cards and rows, `lg` 32px in dialogs, `touch` 44px on phones. On `bg-panel` prefer `raised`.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `variant` | `'primary' \| 'secondary' \| 'ghost' \| 'raised' \| 'danger' \| 'danger-solid'` |  |
| `size` | `'sm' \| 'md' \| 'lg' \| 'touch'` |  |
| `icon` | `string` | Icon name before the label |
| `mark` | `node` | Another company’s logo before the label. Use BrandMark |
| `iconEnd` | `string` | Small icon after it |
| `loading` | `boolean` | Spinner, and disables it |
| `block` | `boolean` |  |
| `href` | `string` | Renders a link |
| `disabled` | `boolean` |  |
| `onClick` | `fn` |  |
| `children` | `node` |  |

## Example

```jsx
const R=({l,children})=><div className="ls-row"><span className="ls-muted" style={{width:88,fontSize:12}}>{l}</span>{children}</div>; return <div className="ls-demo col">{[['primary','Primary'],['secondary','Secondary'],['ghost','Ghost'],['danger','Destructive']].map(([v,l])=><R key={v} l={l}><Button variant={v}>{v==='danger'?'Revoke access':'Save rule'}</Button><Button variant={v} icon={v==='danger'?'trash':'plus'}>{v==='danger'?'Delete':'New rule'}</Button><Button variant={v} loading>Saving</Button><Button variant={v} disabled>Disabled</Button></R>)}<R l="Final delete"><Button variant="danger-solid">Delete agent</Button></R><R l="Sizes"><Button size="sm">Small</Button><Button>Medium</Button><Button size="lg">Large</Button><Button size="touch">Touch</Button></R></div>
```
