# SuccessState

A finished flow, and where to go next.

For the end of a multi-step flow. A single save needs only a toast.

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
<SuccessState title="Calendar is connected" actions={<><Button>Set permissions</Button><Button variant="primary">Done</Button></>}>Agents can read events. They’ll ask before they change any.</SuccessState>
```
