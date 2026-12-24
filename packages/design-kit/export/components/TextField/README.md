# TextField

One line of text.

Wrap in `Field` to add a label, help and errors. Placeholders show a format, never the label.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `icon` | `string` |  |
| `prefix` | `string` |  |
| `suffix` | `node` |  |
| `mono` | `boolean` | For ids, hosts and codes |
| `size` | `'touch'` | 44px, for phones and sign-in |
| `invalid` | `boolean` | Set by Field |
| `value` | `string` |  |
| `onChange` | `(e: ChangeEvent) => void` |  |
| `disabled` | `boolean` |  |

## Example

```jsx
<div className="ls-demo col" style={{maxWidth:360}}><TextField aria-label="Name" defaultValue="Release notes"/><TextField aria-label="Host" mono prefix="https://" placeholder="relay.local:8443"/><TextField aria-label="Off" disabled defaultValue="Managed by your admin"/></div>
```
