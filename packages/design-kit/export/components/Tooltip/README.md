# Tooltip

Names an icon button and shows its shortcut.

Never put anything here that people need to finish the task.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `label` (required) | `string` |  |
| `kbd` | `string` |  |
| `side` | `'top' \| 'bottom'` |  |
| `open` | `boolean` |  |
| `children` (required) | `element` |  |

## Example

```jsx
<div className="ls-demo" style={{paddingTop:52,gap:90,paddingLeft:80}}><Tooltip open label="Copy link" kbd="⌘ L"><IconButton icon="link" variant="secondary" label="Copy link"/></Tooltip><Tooltip label="Notifications"><IconButton icon="bell" variant="secondary" label="Notifications"/></Tooltip></div>
```
