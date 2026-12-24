# ApprovalDetailPage

One request on its own page, as opened from a notification.

Works without the rest of the app: everything needed to decide is here.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell active="approvals" header={<PageHeader breadcrumb={<Breadcrumb items={[{label:'Approvals',icon:'inbox'},{label:'Change a file in rider-app'}]}/>}/>} rail={<><Card title="Request"><DescriptionList labelWidth={80} items={[{label:'Asked',value:'8:56 PM'},{label:'Run',value:<TextLink>Trip sync, run 14</TextLink>},{label:'Rule',value:'Ask before writing'}]}/></Card><Card title="Earlier from this agent"><span className="ls-muted">12 approved, 1 denied in the last 30 days.</span></Card></>}><div className="ls-page"><ApprovalDetail agent="Trip sync" title="Change a file in rider-app" reason="Fixes the stale pickup time after the app reconnects." risk="high" paused seconds={1420} details={[{label:'Repository',value:<InlineCode>rider-app</InlineCode>},{label:'Branch',value:<InlineCode>trip-reconnect</InlineCode>},{label:'Checks',value:<StatusIndicator tone="success">All 24 passed</StatusIndicator>}]} payload={<DiffView file="useTripSync.ts" path="client/src/sync" patch={"@@ -27,3 +27,4 @@\n-  socket.on(\"reconnect\", () => {\n-    setTrip(cache.read(tripId));\n+  socket.on(\"reconnect\", async () => {\n+    const trip = await fetchTrip(tripId);\n+    setTrip(trip);\n   });"}/>} riskNote="This file runs for every rider with a trip in progress."/></div></Shell>
```
