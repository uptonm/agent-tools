# Toast

Confirms something that just happened, then leaves.

Show in `ToastRegion`, bottom right, for about 5 seconds; keep errors until dismissed. Offer undo when you can.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `title` (required) | `string` |  |
| `tone` | `'info' \| 'success' \| 'warning' \| 'danger'` |  |
| `icon` | `string` |  |
| `action` | `string` |  |
| `onAction` | `fn` |  |
| `onDismiss` | `fn` |  |
| `children` | `node` |  |

## Example

```jsx
<div className="ls-demo" style={{alignItems:'flex-start'}}><Toast tone="success" title="Rule saved" action="Undo" onDismiss={()=>{}}>Release notes can now post to #releases.</Toast><Toast tone="danger" title="Message not sent" action="Try again" onDismiss={()=>{}}>Mail didn’t respond.</Toast></div>
```
