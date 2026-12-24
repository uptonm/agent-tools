# ServerSetupPage

First-time setup of a server.

One step open at a time. Checks run by themselves, and a failed one says how to fix it.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Full><div style={{width:'100%',maxWidth:560}}><BackLink>Home box</BackLink><h1 style={{marginTop:8}}>Set up your server</h1><p className="ls-lead">About 5 minutes. You can leave and come back.</p><Card><div style={{padding:8}}><SetupStepper current={1} steps={[{title:'Install Relay',description:'Version 4.12 on hallway-box'},{title:'Connect it to your account',description:'Run this on the server, then approve the code here.'},{title:'Check the connection'},{title:'Choose your first app'}]}><div className="ls-stack" style={{gap:12}}><CopyField label="Command" value="relay login --server hallway-box"/><Card><ChecklistItem state="done" title="Server found" description="hallway-box, 192.168.1.20"/><ChecklistItem state="busy" title="Waiting for the code" description="It expires in 9 minutes."/><ChecklistItem title="Verify the certificate"/></Card><div className="ls-row"><Button variant="primary" disabled>Continue</Button><Button variant="ghost">I’m stuck</Button></div></div></SetupStepper></div></Card></div></Full>
```
