# Card

A panel that groups related content.

Don’t nest cards. Set `flush` when it holds rows, so their hover reaches the edge.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `title` | `node` |  |
| `icon` | `string` |  |
| `actions` | `node` |  |
| `footer` | `node` |  |
| `flush` | `boolean` |  |
| `children` (required) | `node` |  |

## Example

```jsx
<div className="ls-demo" style={{alignItems:'flex-start'}}><div style={{width:300}}><Card title="Milestones" actions={<IconButton size="sm" icon="plus" label="Add milestone"/>}><span className="ls-muted">Break the work into stages, each with its own date.</span></Card></div><div style={{width:300}}><Card flush title="Recent" footer={<TextLink tone="quiet">See all</TextLink>}><ListRow onClick={()=>{}} lead={<Icon name="file" size={14}/>} title="Rollout plan"/><ListRow onClick={()=>{}} lead={<Icon name="file" size={14}/>} title="Reconnect behavior"/></Card></div></div>
```
