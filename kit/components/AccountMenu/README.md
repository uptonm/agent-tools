# AccountMenu

The workspace switcher and account actions at the top of the sidebar.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `workspace` (required) | `string` |  |
| `user` | `{ email: string }` |  |
| `items` | `MenuEntry[]` | Replaces the default entries |
| `compact` | `boolean` | Avatar only |

## Example

```jsx
<div className="ls-demo" style={{minHeight:290,alignItems:'flex-start'}}><AccountMenu workspace="Relay" user={{email:'dana@relay.example'}} defaultOpen/></div>
```
