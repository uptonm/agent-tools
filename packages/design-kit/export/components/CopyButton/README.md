# CopyButton

Copies a value and confirms in place.

The label turns to “Copied” for 1.6 seconds, so no toast is needed.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `value` (required) | `string` |  |
| `label` | `string` |  |
| `iconOnly` | `boolean` |  |

## Example

```jsx
<div className="ls-demo"><CopyButton value="relay login" label="Copy command"/><CopyButton value="x" iconOnly label="Copy"/></div>
```
