# Switch

Turns one setting on or off, right away.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `label` | `node` |  |
| `help` | `string` |  |
| `end` | `boolean` | Puts the switch after the label |
| `checked` | `boolean` |  |
| `defaultChecked` | `boolean` |  |
| `onChange` | `(checked: boolean) => void` |  |

## Example

```jsx
<div className="ls-demo col" style={{maxWidth:380}}><Switch label="Create more" /><Switch end defaultChecked label="Autopilot" help="Agents continue without asking for low-risk actions."/><Switch end disabled label="Require a passkey" help="Set by your workspace admin."/></div>
```
