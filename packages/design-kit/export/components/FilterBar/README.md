# FilterBar

Builds a filter from fields, then saves it as a view.

Each filter reads as a phrase. Clicking “is” flips it to “is not”.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `fields` (required) | `{ label: string; icon?: string; options: string[] }[]` |  |
| `filters` | `{ field: string; op: string; value: string }[]` |  |
| `defaultFilters` | `same` |  |
| `onChange` | `(filters) => void` |  |
| `onSave` | `fn` |  |
| `children` | `node` | Right side |

## Example

```jsx
<div className="ls-demo col"><FilterBar onSave={()=>{}} fields={[{label:'Agent',icon:'bot',options:['Release notes','Inbox triage']},{label:'Decision',icon:'check',options:['approved','denied']},{label:'App',icon:'grid',options:['Calendar','Mail']}]} defaultFilters={[{field:'Agent',op:'is',value:'Inbox triage'},{field:'Decision',op:'is not',value:'approved'}]}/></div>
```
