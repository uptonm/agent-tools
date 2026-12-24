# AuthLayout

The page around signing in, codes and consent.

Put one `AuthCard`, or a step built on it, inside. The frame is the same as `AppShell`, so the page doesn’t jump when the app opens. It answers to its own width: under 560px the card disappears, the content goes edge to edge and the footer drops to the bottom.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `brand` (required) | `{ name: string; icon?: string; src?: string }` |  |
| `actions` | `node` | Right side of the header. One quiet link at most |
| `height` | `string` | For mockups. Fills the window by default |
| `children` (required) | `node` |  |

## Example

```jsx
const Page=(p)=><AuthLayout brand={{name:'Relay'}} height="100%" {...p}><AuthCard icon="log-out" title="You’re signed out" description="Agents keep working. Requests will wait for you." foot={<span>Not Dana? <TextLink inline>Use another account</TextLink></span>}><Button size="touch" variant="primary" block>Sign in again</Button></AuthCard></AuthLayout>;
return <div className="ls-demo" style={{flexWrap:'nowrap',gap:24,background:'var(--bg-sidebar)'}}><div style={{flex:1,height:520}}><Page actions={<TextLink tone="quiet">Help</TextLink>}/></div><div style={{width:300,height:520,borderRadius:28,overflow:'hidden',boxShadow:'0 0 0 var(--hairline) var(--border-strong)'}}><Page/></div></div>
```
