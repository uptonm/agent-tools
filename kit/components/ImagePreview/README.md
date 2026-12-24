# ImagePreview

An image with its name and a way to open it.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `src` | `string` |  |
| `alt` (required) | `string` |  |
| `name` | `string` |  |
| `size` | `string` |  |
| `ratio` | `string` |  |
| `onOpen` | `fn` |  |

## Example

```jsx
<div className="ls-demo"><div style={{width:300}}><ImagePreview alt="Floor plan with the box in the hallway" name="floor-plan.png" size="1.2 MB" onOpen={()=>{}}><svg viewBox="0 0 160 100" width="100%" height="100%" fill="none" stroke="var(--border-control)" strokeWidth="1.2"><path d="M20 12h120v76H20zM74 12v20M74 46v42M20 58h30M62 58h12M74 40h26M112 40h28M74 66h66"/><circle cx="86" cy="53" r="4" fill="var(--accent)" stroke="none"/></svg></ImagePreview></div></div>
```
