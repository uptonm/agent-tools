# Accordion

Sections that open one at a time.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `items` (required) | `{ title: string; icon?: string; meta?: string; children: node }[]` |  |
| `multiple` | `boolean` |  |
| `defaultOpen` | `string[]` |  |

## Example

```jsx
<div className="ls-demo col"><Accordion defaultOpen={['Calendar']} items={[{title:'Calendar',icon:'calendar',meta:'3 of 4 allowed',children:'Can read, create and move events. Can’t delete them.'},{title:'Mail',icon:'mail',meta:'1 of 5 allowed',children:'Can read messages.'},{title:'Files',icon:'folder',meta:'Blocked',children:'No access.'}]}/></div>
```
