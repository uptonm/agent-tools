# NotFoundPage

The address leads nowhere (404).

## Example

The body of the template. `Shell` is `AppShell` with the sample sidebar and `Full` is a centered page on `bg-sidebar`; both are defined in `preview.html`.

```jsx
<Shell header={<PageHeader title="Not found"/>}><StateMessage page heading="h1" icon="compass" code="404" title="Nothing lives at this address" actions={<><Button icon="search">Search</Button><Button variant="primary">Go to approvals</Button></>}>It may have been deleted, or the link is missing a piece.</StateMessage></Shell>
```
