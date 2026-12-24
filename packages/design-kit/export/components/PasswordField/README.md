# PasswordField

A password with a show and hide button.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `value` | `string` |  |
| `onChange` | `(e: ChangeEvent) => void` |  |
| `autoComplete` | `string` | current-password by default; use new-password on sign-up |

## Example

```jsx
<div className="ls-demo col" style={{maxWidth:320}}><PasswordField aria-label="Password" defaultValue="example-only"/></div>
```
