# Dialog

A task that needs full attention, over a scrim.

Focus moves in on open, stays inside, and returns on close. Escape and a click outside close it. Mark the first field with `data-autofocus`. `lg` is for composing. Set `contained` only to draw it inside a mockup.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `open` | `boolean` |  |
| `onClose` | `fn` |  |
| `title` (required) | `node` |  |
| `description` | `string` |  |
| `size` | `'lg'` |  |
| `footer` | `node` | Buttons, primary last |
| `footerStart` | `node` |  |
| `headerActions` | `node` |  |
| `contained` | `boolean` |  |
| `children` (required) | `node` |  |

## Example

```jsx
<div className="ls-stage" style={{height:400}}><Dialog contained title="New approval rule" onClose={()=>{}} description="Decide what this agent can do without asking." footerStart={<Switch label="Create more"/>} footer={<><Button size="lg">Cancel</Button><Button size="lg" variant="primary">Create rule</Button></>}><div className="ls-stack" style={{gap:14}}><Field label="Name"><TextField defaultValue="Post release notes"/></Field><Field label="When it wants to post"><RadioGroup label="When it wants to post" defaultValue="Ask for new channels" options={['Ask every time','Ask for new channels','Always allow']}/></Field></div></Dialog></div>
```
