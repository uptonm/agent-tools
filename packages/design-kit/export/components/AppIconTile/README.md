# AppIconTile

The rounded square that stands for an app, device or project.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `name` (required) | `string` |  |
| `icon` | `string` |  |
| `src` | `string` | The service’s own icon |
| `color` | `string` | CSS color for tint and glyph |
| `size` | `number` |  |

## Example

```jsx
<div className="ls-demo"><AppIconTile name="Calendar" icon="calendar" color="var(--info)" size={48}/><AppIconTile name="Mail" icon="mail" color="var(--danger)"/><AppIconTile name="Files" icon="folder" color="var(--warning)"/><AppIconTile name="Server" icon="server" size={28}/><AppIconTile name="Repos" icon="branch" color="var(--violet)" size={20}/></div>
```
