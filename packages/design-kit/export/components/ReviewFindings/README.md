# ReviewFindings

Problems found in a review, grouped by kind, each with a resolve check.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `title` | `string` |  |
| `groups` (required) | `{ label: string; items: { title: string; tag?: string; resolved?: boolean }[] }[]` |  |
| `onToggle` | `(finding, resolved: boolean) => void` |  |
| `onOpen` | `(finding) => void` |  |
| `actions` | `node` |  |

## Example

```jsx
<div className="ls-demo col"><ReviewFindings title="Agent review" actions={<IconButton size="sm" icon="more" label="Review options"/>} groups={[{label:'Bugs',items:[{title:'Overlapping reconnects can apply an older trip'}]},{label:'Maintainability',items:[{title:'Cancel the previous request when a new one begins',tag:'Non-blocking',resolved:true}]}]}/></div>
```
