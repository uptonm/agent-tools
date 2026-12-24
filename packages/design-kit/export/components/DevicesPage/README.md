# DevicesPage

Where you are signed in, and the tokens that act for you.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell active="devices" header={<PageHeader title="Devices"/>}><div className="ls-page"><h1>Devices and tokens</h1><p className="ls-lead">Sign out anything you don’t recognize. It loses access right away.</p><SectionHeader title="Devices" count={3} actions={<Button size="sm" variant="danger">Sign out all others</Button>}/><Card flush><DeviceRow current name="Dana’s laptop" detail="Chrome on macOS, Boston"/><DeviceRow name="Dana’s phone" kind="phone" detail="Relay for iOS 4.12" lastSeen="2026-12-23T18:20:00" now={now}/><DeviceRow name="Living room tablet" kind="tablet" detail="Safari on iPadOS" trusted={false} lastSeen="2026-12-10T18:20:00" now={now}/></Card><div style={{height:32}}/><SectionHeader title="API tokens" count={2} description="For scripts and other tools." actions={<Button size="sm" icon="plus">New token</Button>}/><Card flush><ApiTokenRow name="Backup script" prefix="rly_live_8f2" scopes={['read']} lastUsed="2026-12-23T03:00:00" now={now} expires="Mar 1"/><ApiTokenRow name="Laptop CLI" prefix="rly_live_c41" scopes={['read','approve']} state="expiring" lastUsed="2026-12-22T12:00:00" now={now} expires="tomorrow"/></Card></div></Shell>
```
