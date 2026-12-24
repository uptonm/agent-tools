# PlanSummary

The current plan, what is used and when it renews.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `name` (required) | `string` |  |
| `price` (required) | `string` |  |
| `badge` | `string` |  |
| `usage` | `{ label: string; used: number; limit: number }[]` |  |
| `renews` | `string` |  |
| `action` | `node` |  |
| `features` | `node` |  |

## Example

```jsx
<div className="ls-demo"><div style={{width:360}}><PlanSummary name="Home" badge="Current" price="$8 a month" usage={[{label:'Agents',used:4,limit:5},{label:'Runs this month',used:1840,limit:5000}]} renews="Renews Jan 14" action={<Button size="sm" variant="raised">Change plan</Button>}/></div></div>
```
