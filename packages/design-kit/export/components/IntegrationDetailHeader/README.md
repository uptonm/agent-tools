# IntegrationDetailHeader

The top of an integration’s page.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `name` (required) | `string` |  |
| `description` (required) | `string` |  |
| `icon` | `string` |  |
| `src` | `string` |  |
| `color` | `string` |  |
| `status` | `ConnectionStatusProps['status']` |  |
| `meta` | `node` |  |
| `actions` | `node` |  |

## Example

```jsx
<div className="ls-demo col"><IntegrationDetailHeader name="Calendar" icon="calendar" color="var(--info)" description="Read, create and move events." status="connected" meta={<span className="ls-muted">Used by 3 agents</span>} actions={<><ExternalLinkButton href="#">Open</ExternalLinkButton><IconButton icon="more" label="More" variant="secondary"/></>}/></div>
```
