# FieldLabel

The name of a field.

`Field` renders this for you. Use it alone only for custom layouts, with `htmlFor`.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `htmlFor` | `string` |  |
| `optional` | `boolean` |  |
| `children` (required) | `node` |  |

## Example

```jsx
<div className="ls-demo"><FieldLabel>Agent name</FieldLabel><FieldLabel optional>Description</FieldLabel></div>
```
