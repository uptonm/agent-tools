# ExternalLinkButton

A button that opens another site in a new tab.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `href` (required) | `string` |  |
| `variant` | `ButtonProps['variant']` |  |
| `children` (required) | `node` |  |

## Example

```jsx
<div className="ls-demo"><ExternalLinkButton href="#">Open in Calendar</ExternalLinkButton><ExternalLinkButton href="#" variant="ghost">Read the docs</ExternalLinkButton></div>
```
