# Home Connection

Design sketch for [UPT-356](https://linear.app/uptonm/issue/UPT-356). The kit renders sample data for visual review.

| View                  | Desktop, 1440 × 900              | Phone, 390 × 844             |
| --------------------- | -------------------------------- | ---------------------------- |
| Online                | [Desktop](desktop.png)           | [Phone](phone.png)           |
| Offline and waiting   | [Desktop](offline-desktop.png)   | [Phone](offline-phone.png)   |
| Home Assistant detail | [Desktop](connector-desktop.png) | [Phone](connector-phone.png) |

From the repository root, run `bun packages/design-kit/docs/sketches/home-connection/serve.ts` and open the printed address. Restart after editing. Add `?scene=offline`, `?scene=setup`, or `?scene=outdated` to preview those states. Select a local connector row to open its detail page.

The health panel shows the route from Agent Tools through the tunnel and the machine at home to each local connector. The 24-hour sample ends at 09:30. The online scenario contains an eight-minute outage from 02:12 to 02:20. The offline scenario also shows an ongoing outage since 09:12. Uptime is derived from those outage intervals. Latency, handshake time, and the work waiting for the connection are sample values.

On desktop, connector discovery, recent events, and connection settings sit below the full-width health panel. On phones, the device branches form a two-column grid and the rest follows in reading order. The Replace and Remove confirmations explain what changes and how to recover.

Terminal commands wrap. Vertical scrolling uses the kit’s colors, with overscroll disabled.
