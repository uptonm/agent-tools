# Notifications sketch

[UPT-358](https://linear.app/uptonm/issue/UPT-358/notifications-page-looks-as-good-as-tasks) · [Desktop, 1440 × 900](desktop.png) · [Phone, 390 × 844](phone.png)

From the repository root, run `bun packages/design-kit/docs/sketches/notifications/serve.ts` and open http://127.0.0.1:4358/.

| Path           | Sample                                                                 |
| -------------- | ---------------------------------------------------------------------- |
| `/`            | Five browsers and devices, including an iPhone with a delivery problem |
| `/empty`       | A browser that can receive notifications with no devices set up        |
| `/loading`     | The browser check is still running. Saved devices are visible          |
| `/blocked`     | The browser has denied permission                                      |
| `/unsupported` | This browser can’t receive notifications                               |
| `/home-screen` | Safari instructions for adding the app to the iPhone Home Screen       |

The **How to fix** link opens `/delivery-help`, with recovery steps for the iPhone. See [desktop detail](desktop-detail.png) and [phone detail](phone-detail.png).

Both overview screenshots show the result of pressing Send a test, with two deliveries and one failure.

The ring counts devices with notifications turned on, including an enabled device with a delivery problem. The switches and Send a test use sample data in memory. They reset on reload and make no service calls.

Both widths use one column. On a phone, device states wrap under the names and the four reasons stack. The switch hit areas are 44 px. The page scrolls vertically inside the frame, with the navigation in reach at the bottom.
