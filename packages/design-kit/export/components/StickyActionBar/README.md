# StickyActionBar

Holds save and cancel at the bottom of a long form.

Show it only while there are unsaved changes. The last child in a scrolling container.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `note` | `node` | State on the left |
| `children` (required) | `node` | Buttons, primary last |

## Example

```jsx
<StickyActionBar note="2 unsaved changes"><Button>Discard</Button><Button variant="primary">Save changes</Button></StickyActionBar>
```
