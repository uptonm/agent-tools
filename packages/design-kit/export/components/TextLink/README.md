# TextLink

A link in text or beside it.

Set `inline` inside a sentence so it is underlined and not told apart by color alone. With `onClick` and no `href` it is a real button.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `href` | `string` |  |
| `onClick` | `fn` |  |
| `tone` | `'quiet'` |  |
| `inline` | `boolean` |  |
| `external` | `boolean` | New tab, with an icon |
| `children` (required) | `node` |  |

## Example

```jsx
<div className="ls-demo"><span>Agents ask before they send. <TextLink inline>Change this rule</TextLink>.</span><TextLink>See all</TextLink><TextLink tone="quiet">Learn more</TextLink><TextLink external>Status page</TextLink></div>
```
