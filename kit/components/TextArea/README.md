# TextArea

Several lines of plain text.

For prompts to an agent use `Composer`.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `rows` | `number` |  |
| `invalid` | `boolean` |  |
| `value` | `string` |  |
| `onChange` | `(e: ChangeEvent) => void` |  |

## Example

```jsx
<div className="ls-demo col" style={{maxWidth:420}}><TextArea aria-label="Instructions" defaultValue="Summarize merged work every Friday. Skip dependency bumps."/></div>
```
