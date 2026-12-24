# ConfirmDialog

Asks once before something that can’t be undone.

The title is the question, the body is the consequence, the button repeats the verb. Focus starts on cancel. Use `confirmText` only for deleting a whole workspace or box. If it can be undone, skip the dialog and offer undo in a toast.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `title` (required) | `string` |  |
| `description` (required) | `string` |  |
| `confirmLabel` (required) | `string` |  |
| `cancelLabel` | `string` |  |
| `destructive` | `boolean` |  |
| `confirmText` | `string` | Must be typed first |
| `onConfirm` (required) | `fn` |  |
| `onCancel` (required) | `fn` |  |
| `contained` | `boolean` |  |

## Example

```jsx
<div className="ls-stage" style={{height:300}}><ConfirmDialog contained destructive title="Revoke this token?" description="Release notes and Inbox triage stop working right away. You can’t restore a revoked token." confirmLabel="Revoke token" onCancel={()=>{}} onConfirm={()=>{}}/></div>
```
