# IconButton

A button with only an icon. Always takes a label.

Use for actions people repeat and know: close, more, copy, search. The label is the accessible name and the native tooltip.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `icon` (required) | `string` |  |
| `label` (required) | `string` | Required |
| `variant` | `ButtonProps['variant']` | Default ghost |
| `size` | `ButtonProps['size']` |  |
| `pressed` | `boolean` | For toggles |

## Example

```jsx
<div className="ls-demo"><IconButton icon="more" label="More"/><IconButton icon="search" label="Search" variant="secondary"/><IconButton icon="panel" label="Details" variant="secondary" pressed/><IconButton icon="x" label="Close" size="lg"/><IconButton icon="paperclip" label="Attach" size="sm" variant="raised"/></div>
```
