# ApprovalDetail

The full request: what, why, and the exact payload.

Show the payload as it will be sent, never a summary of it.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `agent` (required) | `string` |  |
| `title` (required) | `string` |  |
| `reason` | `string` |  |
| `details` | `{ label: string; value: node }[]` |  |
| `risk` | `'low' \| 'medium' \| 'high'` |  |
| `riskNote` | `string` |  |
| `payload` | `node` | CodeBlock, DiffView or a Card |
| `seconds` | `number` |  |
| `decision` | `'approved' \| 'denied' \| 'expired'` |  |
| `remember` | `MenuEntry[]` |  |
| `onApprove` | `fn` |  |
| `onDeny` | `fn` |  |

## Example

```jsx
<div className="ls-demo col" style={{maxWidth:640}}><ApprovalDetail agent="Trip planner" title="Create an event with 3 guests" reason="You asked it to book dinner after the flight lands." risk="low" seconds={840} details={[{label:'Calendar',value:'Personal'},{label:'When',value:'Dec 29, 7:00 to 9:00 PM'},{label:'Guests',value:'Sam Lee, Priya Nair, Ben Okafor'}]} riskNote="Guests get an invite from your account as soon as you approve."/></div>
```
