# ApprovalCard

One request from an agent, ready to approve or deny.

The title says exactly what will happen, with the real recipient or amount. Keep the card after a decision so people can see what they chose.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `agent` (required) | `string` |  |
| `title` (required) | `string` |  |
| `reason` | `string` |  |
| `details` | `{ label: string; value: node }[]` |  |
| `risk` | `'low' \| 'medium' \| 'high'` |  |
| `seconds` | `number` | Until it expires |
| `decision` | `'approved' \| 'denied' \| 'expired'` |  |
| `decidedBy` | `string` |  |
| `remember` | `MenuEntry[]` | “Always allow” choices |
| `busy` | `'approve' \| 'deny'` |  |
| `onApprove` | `fn` |  |
| `onDeny` | `fn` |  |
| `onOpen` | `fn` |  |

## Example

```jsx
const details=[{label:'To',value:'team@relay.example (42 people)'},{label:'Subject',value:'Relay 4.12 is out'},{label:'From',value:'dana@relay.example'}]; return <div className="ls-demo col" style={{maxWidth:560}}><ApprovalCard agent="Release notes" title="Send an email to 42 people" reason="The 4.12 release was merged and you asked for an announcement." risk="medium" seconds={272} details={details} onOpen={()=>{}} remember={[{label:'Approve for this list',description:'team@relay.example, always'},{label:'Approve for 1 hour'}]}/><ApprovalCard agent="Inbox triage" title="Archive 38 newsletters" decision="approved" decidedBy="Approved by Dana, 8:41 PM"/></div>
```
