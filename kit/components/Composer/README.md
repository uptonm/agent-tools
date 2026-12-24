# Composer

The prompt box: context chips, @ mentions, pickers, attachments, send and stop.

Enter sends, Shift+Enter adds a line, @ opens the context list, Backspace in an empty box removes the last chip. While an agent works, pass `running` so send becomes stop. Keep pickers to three.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `value` | `string` |  |
| `defaultValue` | `string` |  |
| `onChange` | `(text: string) => void` |  |
| `context` | `Mention[]` | { label, icon?, color?, kind? } |
| `onContext` | `(context: Mention[]) => void` |  |
| `mentions` | `Mention[]` | What @ can add |
| `modes` | `{ id: string; label: string; icon?: string }[]` |  |
| `mode` | `string` |  |
| `onMode` | `(id: string) => void` |  |
| `pickers` | `{ label: string; value: string; icon?: string; items: MenuEntry[] }[]` |  |
| `files` | `{ name: string; progress?: number }[]` |  |
| `running` | `boolean` |  |
| `onSend` | `({ text, context }) => void` |  |
| `onStop` | `fn` |  |
| `onAttach` | `fn` |  |
| `placeholder` | `string` |  |

## Example

```jsx
const [mode,setMode]=useState('code'),[run,setRun]=useState(false),[model,setModel]=useState('Balanced'); return <div className="ls-demo col" style={{paddingTop:120}}><Composer mode={mode} onMode={setMode} running={run} onSend={()=>setRun(true)} onStop={()=>setRun(false)} modes={[{id:'task',label:'Task',icon:'issues'},{id:'chat',label:'Chat',icon:'message'},{id:'code',label:'Code',icon:'code'}]} context={[{label:'Trip sync',icon:'branch',color:'violet'}]} defaultValue="Refresh the trip after a reconnect. Keep the map where it is. @re" mentions={[{label:'Release notes',icon:'file',kind:'Doc'},{label:'Reconnect behavior',icon:'file',kind:'Doc'},{label:'rider-app',icon:'branch',kind:'Repo'},{label:'Trip sync',icon:'branch',kind:'Repo'}]} files={[{name:'log-1409.txt'}]} pickers={[{label:'Repository',value:'rider-app',icon:'cloud',items:[{label:'rider-app',checked:true},{label:'driver-app'}]},{label:'Model',value:model,icon:'bot',items:['Fast','Balanced','Thorough'].map(m=>({label:m,checked:m===model,onSelect:()=>setModel(m)}))}]}/></div>
```
