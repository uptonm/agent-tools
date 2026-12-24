# FilePreview

A file with its size, upload progress or error.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `name` (required) | `string` |  |
| `size` | `string` |  |
| `icon` | `string` |  |
| `progress` | `number` |  |
| `error` | `string` |  |
| `onOpen` | `fn` |  |
| `onDownload` | `fn` |  |
| `onRemove` | `fn` |  |

## Example

```jsx
<div className="ls-demo"><FilePreview name="rollout-plan.pdf" size="482 KB" onDownload={()=>{}}/><FilePreview name="permissions.ts" size="3 KB" onOpen={()=>{}}/><FilePreview name="recording.zip" progress={40} onRemove={()=>{}}/></div>
```
