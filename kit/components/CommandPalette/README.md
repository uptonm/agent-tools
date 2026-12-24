# CommandPalette

Search and run anything from the keyboard.

Open with ⌘K inside an overlay, 13% from the top. Lead with actions for what is selected, shown as the `context` chip. Verb first: “Pause agent”. Show the shortcut for any command that has one.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `groups` (required) | `{ heading?: string; items: { label: string; icon?: string; kbd?: string; keywords?: string; onSelect?: fn }[] }[]` |  |
| `context` | `node` | What the commands act on |
| `onClearContext` | `fn` |  |
| `placeholder` | `string` |  |
| `hint` | `node` |  |
| `onClose` | `fn` |  |

## Example

```jsx
<div className="ls-stage" style={{padding:24}}><CommandPalette context="Agent · Release notes" onClearContext={()=>{}} groups={[{items:[{label:'Pause agent',icon:'pause',kbd:'P'},{label:'Change permissions…',icon:'shield',kbd:'⇧ P'},{label:'Copy link',icon:'link',kbd:'⌘ ⇧ ,'}]},{heading:'Go to',items:[{label:'Approvals',icon:'inbox',kbd:'G then A'},{label:'Integrations',icon:'grid',kbd:'G then I'},{label:'Devices',icon:'laptop'}]}]}/></div>
```
