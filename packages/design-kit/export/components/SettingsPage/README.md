# SettingsPage

Workspace settings with a sticky save bar.

Settings that apply right away are switches. The rest wait for save.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell active="settings" header={<PageHeader title="Settings"/>} toolbar={<div className="ls-toolbar"><Tabs items={['General','Approvals','Members','Plan','API']} defaultValue="Approvals"/></div>}><div style={{display:'flex',flexDirection:'column',minHeight:'100%'}}><div className="ls-page" style={{flex:1,width:'100%'}}><h1>Approvals</h1><p className="ls-lead">When agents have to ask, and who can say yes.</p><FormSection title="Default rule" description="For any action without its own rule."><RadioGroup cards label="Default rule" defaultValue="risky" options={[{value:'all',label:'Ask every time',help:'Safest. Expect a few requests a day.'},{value:'risky',label:'Ask when it changes something',help:'Reading goes through. Sending, paying and deleting ask.'}]}/></FormSection><FormSection title="Requests" description="How long they wait, and where they show up."><Field label="Expire after"><Select defaultValue="60" options={[{value:'15',label:'15 minutes'},{value:'60',label:'1 hour'},{value:'1440',label:'1 day'}]}/></Field><Switch end defaultChecked label="Send to my phone" help="Approve from the notification."/><Switch end label="Email me what expired"/></FormSection><FormSection title="Who can approve"><Combobox aria-label="Approvers" multiple defaultValue={['d','s']} options={[{value:'d',label:'Dana Ortiz',lead:<Avatar name="Dana Ortiz" size={14}/>},{value:'s',label:'Sam Lee',lead:<Avatar name="Sam Lee" size={14}/>},{value:'p',label:'Priya Nair',lead:<Avatar name="Priya Nair" size={14}/>}]}/></FormSection></div><StickyActionBar note="2 unsaved changes"><Button>Discard</Button><Button variant="primary">Save changes</Button></StickyActionBar></div></Shell>
```
