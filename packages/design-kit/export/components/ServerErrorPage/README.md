# ServerErrorPage

Relay itself failed (500).

No shell: the app may be what broke. Give a reference people can send.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Full><StateMessage page heading="h1" tone="danger" icon="alert" title="Relay stopped answering" actions={<><ExternalLinkButton href="#">Status page</ExternalLinkButton><Button variant="primary" icon="refresh">Try again</Button></>}>Your agents are paused and nothing was lost. This usually clears in a few minutes.<br/><span className="ref">Reference 7f3a-20c1</span></StateMessage></Full>
```
