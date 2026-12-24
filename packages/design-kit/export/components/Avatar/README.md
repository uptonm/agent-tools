# Avatar

A person, a workspace (square) or an agent (`bot`).

18px in rows, 20 to 28px as a lead. Without a photo it shows initials on a color picked from the name. `AvatarStack` overlaps several.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `name` (required) | `string` |  |
| `src` | `string` |  |
| `size` | `number` |  |
| `square` | `boolean` |  |
| `bot` | `boolean` |  |
| `icon` | `string` | For bots |

## Example

```jsx
<div className="ls-demo"><Avatar name="Dana Ortiz" size={16}/><Avatar name="Dana Ortiz"/><Avatar name="Sam Lee" size={28}/><Avatar name="Priya Nair" size={40}/><Avatar name="Relay" square size={24}/><Avatar name="Release notes" bot size={28}/><AvatarStack people={['Dana Ortiz','Sam Lee','Priya Nair','Ben Okafor','Lia Chen']}/></div>
```
