# NotAllowedPage

Signed in, but without access to this page.

Say which account is signed in and who can give access.

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell active="agents" header={<PageHeader title="Agents"/>}><StateMessage page heading="h1" icon="lock" title="You don’t have access to this agent" actions={<><Button>Switch account</Button><Button variant="primary">Ask Sam for access</Button></>}>You’re signed in as dana@relay.example. Sam Lee owns it and can let you in.</StateMessage></Shell>
```
