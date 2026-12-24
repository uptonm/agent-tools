# SignInCard

Sign in with Google, or with an email that gets a code.

One card signs people in and signs them up, so nobody has to know which they need. Mark the way someone used last time with `lastUsed`. The Google logo is built in, in one color that follows the theme. Google’s own rules ask for its full-color G on this button and tie them to app verification; to switch, pass `mark={<BrandMark src={file}/>}` with the color file. Other providers bring their logo the same way. If Google’s window is closed or refused, set `error` and keep the email they typed.

## Props

| Prop | Type | Notes |
| --- | --- | --- |
| `app` (required) | `string` |  |
| `providers` | `{ id: string; label: string; mark?: node; lastUsed?: boolean }[]` | Google by default. The id google has its logo already |
| `onProvider` | `(id: string) => void` |  |
| `onEmail` | `(email: string) => void` |  |
| `defaultEmail` | `string` |  |
| `busy` | `string` | A provider’s id, or email |
| `error` | `node` |  |
| `terms` | `node` | Footer line |

## Example

```jsx
const terms=<span>By continuing you accept the <TextLink inline>Terms</TextLink> and <TextLink inline>Privacy policy</TextLink>.</span>;
return <div className="ls-demo" style={{background:'var(--bg-base)',flexWrap:'nowrap',alignItems:'flex-start',gap:16}}><SignInCard app="Relay" terms={terms} providers={[{id:'google',label:'Continue with Google',lastUsed:true}]}/><SignInCard app="Relay" terms={terms} defaultEmail="dana@relay.example" error="Google sign-in didn’t finish. Try again, or use your email."/></div>
```
