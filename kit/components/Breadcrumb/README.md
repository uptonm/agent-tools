# Breadcrumb

Where this page sits. The last item is the page itself.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `items` (required) | `{ label: string; icon?: string; lead?: node; href?: string; onClick?: fn }[]` |  |

## Example

```jsx
<div className="ls-demo"><Breadcrumb items={[{label:'Integrations',icon:'grid'},{label:'Calendar'},{label:'Permissions'}]}/></div>
```
