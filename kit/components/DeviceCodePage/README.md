# DeviceCodePage

Link a terminal or TV by its code. Works: type any 8 letters to reach consent.

Ask people to sign in first, then bring them back here. A code should last 15 minutes and work once. After a wrong or expired code, stay on this step and say which it was. The device waits by itself, so the last page only has to send people back.

## Example

`Auth` is `AuthLayout` with the sample brand, `cli` is the sample request, and `Phone` is a mockup frame; all are defined in `preview.html`.

```jsx
const [step,go]=useState('code'),[busy,setBusy]=useState(false);
const next=(to,ms)=>async()=>{setBusy(true);await wait(ms);setBusy(false);go(to)};
return <Auth>{step==='code'?<DeviceCodeCard user={me} busy={busy} onSubmit={next('consent',700)}/>:step==='consent'?<ConsentScreen {...cli} busy={busy} onAllow={next('done',900)} onDeny={()=>go('denied')}/>:step==='done'?<AuthCard icon="check" tone="success" title="Relay CLI is connected" description="Go back to your terminal. You can close this tab." foot={<TextLink tone="quiet" onClick={()=>go('code')}>Connect another device</TextLink>}/>:<AuthCard icon="ban" title="Nothing was connected" description="The code no longer works. You can close this tab." foot={<TextLink tone="quiet" onClick={()=>go('code')}>Enter another code</TextLink>}/>}</Auth>
```
