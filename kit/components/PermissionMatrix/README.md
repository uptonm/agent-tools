# PermissionMatrix

What each agent may do: allow, ask or block.

Actions run down, agents run across. Group actions by reading and changing. Anything unset is blocked. `mode="check"` gives plain yes or no.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `groups` (required) | `{ label: string; actions: { id: string; label: string; help?: string }[] }[]` |  |
| `columns` (required) | `{ id: string; label: string }[]` |  |
| `value` | `Record<string, Record<string, 'allow' \| 'ask' \| 'block' \| boolean>>` |  |
| `defaultValue` | `same` |  |
| `onChange` | `(value) => void` |  |
| `mode` | `'level' \| 'check'` |  |
| `caption` | `string` |  |

## Example

```jsx
<div className="ls-demo col"><PermissionMatrix caption="Calendar permissions" columns={[{id:'trip',label:'Trip planner'},{id:'inbox',label:'Inbox triage'}]} groups={[{label:'Read',actions:[{id:'list',label:'See events'},{id:'free',label:'See when you’re free'}]},{label:'Change',actions:[{id:'create',label:'Create events',help:'Invites go out from your account'},{id:'delete',label:'Delete events'}]}]} defaultValue={{list:{trip:'allow',inbox:'allow'},free:{trip:'allow',inbox:'ask'},create:{trip:'ask',inbox:'block'},delete:{trip:'ask'}}}/></div>
```
