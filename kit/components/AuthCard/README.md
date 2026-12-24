# AuthCard

One step of signing in: a title, one thing to do, a quiet footer.

The base for every step below. Use it directly for results such as “Connected” or “Link expired”. Use an icon only on results; steps start with the title.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `title` (required) | `string` |  |
| `description` | `node` |  |
| `icon` | `string` |  |
| `tone` | `'success' \| 'danger'` | Colors the icon |
| `mark` | `node` | Replaces the icon, such as app tiles |
| `show` | `node` | Under the title, such as a code to compare |
| `foot` | `node` |  |
| `children` | `node` |  |

## Example

```jsx
<div className="ls-demo" style={{background:'var(--bg-base)',flexWrap:'nowrap',alignItems:'stretch',gap:16}}><AuthCard icon="check" tone="success" title="Relay CLI is connected" description="Go back to your terminal. You can close this tab." foot={<TextLink tone="quiet">See all devices</TextLink>}/><AuthCard icon="clock" title="This code expired" description="Run the command again to get a new one." foot={<TextLink tone="quiet">Enter another code</TextLink>}/></div>
```
