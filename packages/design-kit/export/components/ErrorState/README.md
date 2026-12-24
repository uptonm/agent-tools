# ErrorState

Something failed to load.

Say what failed in the title and what to try in the body. No apologies, no codes in the title.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `icon` | `string` |  |
| `title` | `string` |  |
| `actions` | `node` |  |
| `onRetry` | `fn` |  |
| `page` | `boolean` | Larger type, for a full page |
| `code` | `string` |  |
| `children` | `node` |  |

## Example

```jsx
<ErrorState title="Couldn’t load activity" onRetry={()=>{}}>The home box didn’t answer in time.</ErrorState>
```
