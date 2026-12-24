# StatTile

One number that matters, with its change.

Three or four in an `.ls-stats` grid, at the top of a page. Skip the change when there is nothing to compare with.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `label` (required) | `string` |  |
| `value` (required) | `node` |  |
| `delta` | `string` |  |
| `trend` | `'up' \| 'down'` |  |
| `note` | `string` |  |

## Example

```jsx
<div className="ls-demo col"><div className="ls-stats"><StatTile label="Approvals this week" value="37" delta="12" trend="up" note="more than last week"/><StatTile label="Median wait" value="1m 48s" delta="20s" trend="down" note="faster"/><StatTile label="Denied" value="4" note="Same as last week"/></div></div>
```
