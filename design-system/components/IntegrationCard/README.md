# IntegrationCard

One app you can connect, with its state.

Pass the service’s own icon in `src`. The fallback icon and `color` are for services without one.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `name` (required) | `string` |  |
| `description` (required) | `string` |  |
| `icon` | `string` |  |
| `src` | `string` |  |
| `color` | `string` |  |
| `status` | `'connected' \| 'attention' \| 'error'` |  |
| `account` | `string` |  |
| `badge` | `string` |  |
| `onConnect` | `fn` |  |
| `onOpen` | `fn` |  |

## Example

```jsx
<div className="ls-demo" style={{alignItems:'stretch'}}>{[{name:'Calendar',icon:'calendar',color:'var(--info)',description:'Read and create events.',status:'connected'},{name:'Mail',icon:'mail',color:'var(--danger)',description:'Search, draft and send.',status:'error'},{name:'Repos',icon:'branch',color:'var(--violet)',description:'Open and review pull requests.',badge:'New'}].map(i=><div key={i.name} style={{width:230}}><IntegrationCard {...i}/></div>)}</div>
```
