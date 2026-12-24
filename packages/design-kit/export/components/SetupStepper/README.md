# SetupStepper

Where you are in a setup, and what is left.

Vertical holds the current step’s controls as children. Horizontal is a header for full-page steps.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `steps` (required) | `{ title: string; description?: string }[]` |  |
| `current` | `number` |  |
| `error` | `boolean` | Current step failed |
| `horizontal` | `boolean` |  |
| `children` | `node` | Shown under the current step |

## Example

```jsx
const steps=[{title:'Plug in the box',description:'The light turns white.'},{title:'Join your network',description:'Pick Wi-Fi or use a cable.'},{title:'Name it'},{title:'Connect apps'}]; return <div className="ls-demo col" style={{gap:28}}><SetupStepper horizontal current={1} steps={steps}/><SetupStepper current={1} steps={steps}><div className="ls-row"><Button variant="primary">Choose a network</Button><Button>Use a cable</Button></div></SetupStepper></div>
```
