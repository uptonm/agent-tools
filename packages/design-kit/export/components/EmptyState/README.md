# EmptyState

Nothing here yet, and what to do about it.

For a filter with no matches, name the filter and offer to clear it.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `icon` | `string` |  |
| `title` (required) | `string` |  |
| `actions` | `node` |  |
| `page` | `boolean` | Larger type, for a full page |
| `code` | `string` |  |
| `children` | `node` |  |

## Example

```jsx
<EmptyState icon="bot" title="No agents yet" actions={<Button variant="primary" icon="plus">New agent</Button>}>Create one and choose which apps it can use.</EmptyState>
```
