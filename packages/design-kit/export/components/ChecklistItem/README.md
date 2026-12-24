# ChecklistItem

One thing to do or one check that ran.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `title` (required) | `string` |  |
| `description` | `string` |  |
| `state` | `'done' \| 'busy' \| 'failed'` |  |
| `onChange` | `(done: boolean) => void` |  |
| `action` | `node` |  |

## Example

```jsx
<div style={{padding:16}}><ChecklistItem state="done" title="Create your workspace"/><ChecklistItem state="busy" title="Reach the server" description="relay.local:8443"/><ChecklistItem state="failed" title="Check the certificate" description="It expired on Dec 1." action={<Button size="sm">Renew</Button>}/><ChecklistItem title="Connect your first app" action={<Button size="sm" variant="primary">Connect</Button>}/></div>
```
