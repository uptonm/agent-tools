# Tag

A label people apply, such as a category or scope.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `color` | `string` |  |
| `icon` | `string` |  |
| `small` | `boolean` |  |
| `filled` | `boolean` |  |
| `onRemove` | `fn` |  |
| `children` (required) | `string` |  |

## Example

```jsx
<div className="ls-demo"><Tag color="var(--danger)">Bug</Tag><Tag color="var(--teal)">Mobile</Tag><Tag icon="folder" filled>rider-app</Tag><Tag onRemove={()=>{}}>calendar.read</Tag><Tag small>Non-blocking</Tag></div>
```
