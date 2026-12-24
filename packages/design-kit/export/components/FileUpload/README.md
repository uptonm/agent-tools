# FileUpload

Drop zone with a list of what was added.

Say the limits in `hint` before someone hits them.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `label` | `string` |  |
| `hint` | `string` |  |
| `accept` | `string` |  |
| `multiple` | `boolean` |  |
| `files` | `FilePreviewProps[]` |  |
| `onFiles` | `(files: File[]) => void` |  |
| `onRemove` | `(file) => void` |  |

## Example

```jsx
<div className="ls-demo col" style={{maxWidth:440}}><FileUpload hint="PDF, CSV or images, up to 20 MB" onRemove={()=>{}} files={[{name:'q4-invoices.csv',size:'184 KB'},{name:'floor-plan.png',progress:62},{name:'archive.zip',error:'Larger than 20 MB'}]}/></div>
```
