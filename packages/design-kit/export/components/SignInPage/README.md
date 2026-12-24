# SignInPage

Sign in with Google or an emailed code. Works: try any email, then any 6 digits.

The steps swap inside one `AuthLayout`, so the address stays the same and Back works if you put the step in the URL. In this demo 000000 is the wrong code. After signing in, go to the page they first asked for.

## Example

`Auth` is `AuthLayout` with the sample brand, `cli` is the sample request, and `Phone` is a mockup frame; all are defined in `preview.html`.

```jsx
const [step,go]=useState('start'),[email,setEmail]=useState(''),[busy,setBusy]=useState(null),[error,setError]=useState(null);
const google=async()=>{setBusy('google');await wait(1200);setBusy(null);go('in')};
const send=async(to)=>{setBusy('email');await wait(700);setEmail(to);setBusy(null);go('code')};
const check=async(code)=>{setBusy('code');setError(null);await wait(900);setBusy(null);if(code==='000000')setError('That code isn’t right. 4 tries left.');else go('in')};
return <Auth>{step==='start'?<SignInCard app="Relay" terms={terms} busy={busy} onProvider={google} onEmail={send} defaultEmail={email} providers={[{id:'google',label:'Continue with Google',lastUsed:true}]}/>:step==='code'?<EmailCodeCard autoFocus email={email} busy={busy==='code'} error={error} onSubmit={check} onChangeEmail={()=>{setError(null);go('start')}}/>:<AuthCard icon="check" tone="success" title="You’re signed in" description="Opening your approvals." foot={<TextLink tone="quiet" onClick={()=>go('start')}>Sign out</TextLink>}/>}</Auth>
```
