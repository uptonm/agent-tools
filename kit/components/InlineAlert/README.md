# InlineAlert

A message about one part of the page.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `tone` | `'info' \| 'success' \| 'warning' \| 'danger' \| 'neutral'` |  |
| `title` | `string` |  |
| `actions` | `node` |  |
| `children` (required) | `node` |  |

## Example

```jsx
<div className="ls-demo col"><InlineAlert tone="info">Changes apply to new requests only.</InlineAlert><InlineAlert tone="warning" title="This token expires tomorrow" actions={<Button size="sm">Create a new token</Button>}>Two agents use it.</InlineAlert><InlineAlert tone="danger" title="Payments refused the request">Your account there needs the admin role.</InlineAlert></div>
```
