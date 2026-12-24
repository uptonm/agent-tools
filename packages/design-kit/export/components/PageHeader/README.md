# PageHeader

The 44px bar at the top of the frame.

Give it a `title` on top-level pages and a `Breadcrumb` below them. Actions sit on the right, at most three.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `title` | `string` |  |
| `breadcrumb` | `node` | Replaces the title |
| `meta` | `node` | Beside the title, such as a star button |
| `actions` | `node` |  |

## Example

```jsx
<><PageHeader title="Integrations" actions={<Button size="sm" icon="plus">Add</Button>}/><PageHeader breadcrumb={<Breadcrumb items={[{label:'Agents',icon:'bot'},{label:'Release notes'}]}/>} meta={<><IconButton size="sm" icon="star" label="Add to favorites"/><IconButton size="sm" icon="more" label="More"/></>} actions={<IconButton icon="link" label="Copy link"/>}/></>
```
