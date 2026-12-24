# ApprovalBar

Approve and deny, side by side.

Never color deny red or hide it. Put “always allow” in the menu beside approve, not on the button.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `onApprove` | `(scope: string) => void` |  |
| `onDeny` | `fn` |  |
| `approveLabel` | `string` |  |
| `denyLabel` | `string` |  |
| `remember` | `MenuEntry[]` |  |
| `busy` | `'approve' \| 'deny'` |  |
| `disabled` | `boolean` |  |
| `size` | `ButtonProps['size']` |  |
| `children` | `node` | Left side |

## Example

```jsx
<div className="ls-demo col"><ApprovalBar remember={[{label:'Always allow'}]}><span className="ls-muted">Only you can approve this.</span></ApprovalBar><ApprovalBar busy="approve" approveLabel="Approving"/></div>
```
