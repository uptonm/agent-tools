# SectionHeader

Heads a block of content inside a page.

Use for blocks that need a description or an action. Inside a card, use the card’s own title.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `title` (required) | `string` |  |
| `count` | `number` |  |
| `description` | `string` |  |
| `actions` | `node` |  |

## Example

```jsx
<div className="ls-demo col"><SectionHeader title="Connected apps" count={6} description="Agents can use these when you allow it." actions={<Button size="sm" icon="plus">Connect</Button>}/></div>
```
