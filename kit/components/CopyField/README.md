# CopyField

A value to copy: a token, URL or command.

Set `masked` for secrets.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `value` (required) | `string` |  |
| `label` (required) | `string` |  |
| `masked` | `boolean` |  |
| `mono` | `boolean` |  |

## Example

```jsx
<div className="ls-demo col" style={{maxWidth:440}}><CopyField label="Server URL" value="https://relay.local:8443/mcp"/><CopyField label="Token" masked value="rly_live_example_not_a_real_token"/></div>
```
