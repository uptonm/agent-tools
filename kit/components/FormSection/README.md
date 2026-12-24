# FormSection

A titled group of fields: the reason on the left, the controls on the right.

Stack several; each draws its own divider. Collapses to one column on phones.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `title` (required) | `string` |  |
| `description` | `string` |  |
| `children` (required) | `node` | Fields |

## Example

```jsx
<div className="ls-demo col"><FormSection title="Limits" description="What this agent can do before it has to ask."><Field label="Spending limit" help="Per week."><TextField prefix="$" defaultValue="50"/></Field><Switch label="Allow at night" help="Otherwise it waits until 8 AM."/></FormSection></div>
```
