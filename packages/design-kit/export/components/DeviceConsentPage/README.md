# DeviceConsentPage

The consent step for a device.

The details come from the device’s request. If its location is far from this browser’s, say so in the `warning`.

## Example

`Auth` is `AuthLayout` with the sample brand, `cli` is the sample request, and `Phone` is a mockup frame; all are defined in `preview.html`.

```jsx
return <Auth><ConsentScreen {...cli}/></Auth>
```
