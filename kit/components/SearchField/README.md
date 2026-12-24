# SearchField

Filters what is on the page as you type.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `value` | `string` |  |
| `onChange` | `(value: string) => void` |  |
| `placeholder` | `string` |  |
| `kbd` | `string` | Shortcut hint while empty |

## Example

```jsx
<div className="ls-demo"><div style={{width:280}}><SearchField placeholder="Search integrations" kbd="/"/></div></div>
```
