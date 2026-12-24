# Field

Joins one control to its label, help text and validation.

Always use it around inputs in a form. It sets the ids and ARIA links. Put the error where the help was, say what is wrong and how to fix it.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `label` (required) | `string` |  |
| `help` | `string` |  |
| `error` | `string` | Marks the control invalid |
| `success` | `string` |  |
| `checking` | `string` |  |
| `optional` | `boolean` |  |
| `children` (required) | `element` | Exactly one control |

## Example

```jsx
<div className="ls-demo" style={{alignItems:'flex-start'}}><div style={{width:260}}><Field label="Server address" help="Shown on the back of the box."><TextField mono placeholder="relay.local"/></Field></div><div style={{width:260}}><Field label="Server address" error="No server answers here. Check the port."><TextField mono defaultValue="relay.local:80"/></Field></div><div style={{width:260}}><Field label="Server address" success="Found Relay 4.12"><TextField mono defaultValue="relay.local:8443"/></Field></div><div style={{width:260}}><Field label="Server address" checking="Looking for a server" optional><TextField mono defaultValue="relay.local"/></Field></div></div>
```
