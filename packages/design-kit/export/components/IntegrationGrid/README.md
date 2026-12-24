# IntegrationGrid

Integration cards in columns that fit the width.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `items` | `IntegrationCardProps[]` |  |
| `children` | `node` | li elements, instead of items |

## Example

```jsx
<div className="ls-demo col"><IntegrationGrid items={[{name:'Calendar',icon:'calendar',color:'var(--info)',description:'Read and create events.',status:'connected'},{name:'Files',icon:'folder',color:'var(--warning)',description:'Find and share documents.',status:'connected'},{name:'Payments',icon:'card',color:'var(--success)',description:'Look up invoices and refunds.',status:'attention'},{name:'Messages',icon:'message',color:'var(--teal)',description:'Post to channels you choose.'}]}/></div>
```
