# DeviceCodeMobilePage

Linking a device from a phone: compare, allow, done.

Phones usually arrive by scanning a QR code, so the link carries the code and people compare it instead of typing.

## Example

`Auth` is `AuthLayout` with the sample brand, `cli` is the sample request, and `Phone` is a mockup frame; all are defined in `preview.html`.

```jsx
return <Board><Phone><DeviceCodeCard user={me} code="BDWPHQPK"/></Phone><Phone><ConsentScreen {...cli}/></Phone><Phone><AuthCard icon="check" tone="success" title="Relay CLI is connected" description="Go back to your terminal. You can close this page." foot={<TextLink tone="quiet">See all devices</TextLink>}/></Phone></Board>
```
