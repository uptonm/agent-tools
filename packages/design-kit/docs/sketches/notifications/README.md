# Notifications sketch

[UPT-358](https://linear.app/uptonm/issue/UPT-358/notifications-page-looks-as-good-as-tasks)

| View                  | Desktop, 1440 × 900           | Phone, 390 × 844                                                                 |
| --------------------- | ----------------------------- | -------------------------------------------------------------------------------- |
| Overview after a test | [Desktop](desktop.png)        | [Phone](phone.png) · [Device test and sound after scrolling](phone-delivery.png) |
| History detail        | [Desktop](desktop-detail.png) | [Phone](phone-detail.png)                                                        |

From the repository root, run `bun packages/design-kit/docs/sketches/notifications/serve.ts` and open http://127.0.0.1:4358/.

| Path                    | Sample                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------- |
| `/`                     | Device health, per-device test results after pressing Send a test, and recent notifications |
| `/history/connector`    | A recent approval, with opened, delivered, and failed device outcomes                       |
| `/delivery-help`        | Expired subscription and recovery action                                                    |
| `/delivery-help?iphone` | Repair on the affected device and a prompt to send a new test                               |
| `/sound`                | Per-reason sound controls on a phone. On desktop, Sound settings opens a dialog             |
| `/empty`                | No devices and nothing sent yet                                                             |
| `/nothing-sent`         | Devices ready, with no notification history                                                 |
| `/loading`              | Browser permission check in progress                                                        |
| `/blocked`              | Browser permission denied                                                                   |
| `/unsupported`          | Browser without push support                                                                |
| `/home-screen`          | iPhone Home Screen instructions                                                             |

The overview follows Tasks B’s flat inset surfaces, tinted section bands, and rendered guide lines. Delivery health leads into a dated timeline and separate device controls. The sketch uses sample data. Test results and notification history illustrate the proposed states. The repair action changes the sample iPhone for this browser session, and sound switches use browser storage. There are no service calls.
