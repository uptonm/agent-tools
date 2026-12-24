# InlineValidation

The result of checking a field.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `tone` | `'error' \| 'success' \| 'checking'` |  |
| `children` (required) | `node` |  |

## Example

```jsx
<div className="ls-demo col"><InlineValidation>Enter a date after today.</InlineValidation><InlineValidation tone="success">This name is free.</InlineValidation><InlineValidation tone="checking">Checking the address</InlineValidation></div>
```
