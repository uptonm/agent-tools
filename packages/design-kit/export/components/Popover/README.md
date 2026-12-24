# Popover

A small panel of controls attached to a button.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `trigger` (required) | `element` |  |
| `children` (required) | `node \| ((close: fn) => node)` |  |
| `align` | `'end'` |  |
| `side` | `'top'` |  |
| `width` | `number` |  |
| `label` | `string` |  |
| `defaultOpen` | `boolean` |  |

## Example

```jsx
<div className="ls-demo" style={{minHeight:230,alignItems:'flex-start'}}><Popover defaultOpen width={280} label="Display" trigger={<Button icon="sliders">Display</Button>}><div className="ls-stack" style={{gap:12}}><div className="ls-row" style={{justifyContent:'space-between'}}>Layout<SegmentedControl label="Layout" defaultValue="List" options={['List','Board']}/></div><Switch end label="Show finished" defaultChecked/><Switch end label="Show agents"/></div></Popover></div>
```
