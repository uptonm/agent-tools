# DiscoveryResults

Devices and services found on the network, ready to add.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `items` (required) | `{ id: string; name: string; detail: string; icon?: string; color?: string; match?: string; known?: boolean }[]` |  |
| `selected` | `string[]` |  |
| `defaultSelected` | `string[]` |  |
| `onChange` | `(ids: string[]) => void` |  |
| `scanning` | `boolean` |  |
| `onRescan` | `fn` |  |
| `title` | `string` |  |

## Example

```jsx
<div className="ls-demo col"><DiscoveryResults defaultSelected={['a']} items={[{id:'a',name:'Media server',detail:'192.168.1.31, port 8096',icon:'play',color:'var(--accent)',match:'Ready to add'},{id:'b',name:'Network storage',detail:'192.168.1.12, SMB',icon:'drive'},{id:'c',name:'Thermostat',detail:'192.168.1.44',icon:'thermostat',color:'var(--orange)',known:true}]}/></div>
```
