# Home Connection

Design sketch for [UPT-356](https://linear.app/uptonm/issue/UPT-356). The kit renders sample data. Checks, searches and key forms are simulated in the browser.

| View                  | Desktop, 1440 × 900              | Phone, 390 × 844             |
| --------------------- | -------------------------------- | ---------------------------- |
| Online                | [Desktop](desktop.png)           | [Phone](phone.png)           |
| Offline and waiting   | [Desktop](offline-desktop.png)   | [Phone](offline-phone.png)   |
| Before setup          | [Desktop](setup-desktop.png)     | [Phone](setup-phone.png)     |
| Checking              | [Desktop](loading-desktop.png)   | [Phone](loading-phone.png)   |
| No connectors yet     | [Desktop](empty-desktop.png)     | [Phone](empty-phone.png)     |
| Home Assistant detail | [Desktop](connector-desktop.png) | [Phone](connector-phone.png) |

From the repository root, run `bun packages/design-kit/docs/sketches/home-connection/serve.ts` and open the printed address. Use `?scene=offline`, `?scene=setup`, `?scene=loading`, `?scene=empty`, `?scene=offline-empty`, or `?scene=outdated` to choose a state. Select a local connector row to open its detail page. On a phone, connection settings follow the events and key changes open in a dialog.

The sketch continues the `design-home-connection` revision at `df5d66e8`. Akira’s review asked for a connection path and availability history, then for the denser rows, outlined chips, and pill actions from [Tasks sketch B](https://github.com/uptonm/agent-tools/blob/6207e857/docs/sketches/tasks/b.png). The empty and checking screens extend that same layout.

The health panel shows the route from Agent Tools through the tunnel and the machine at home to each local connector. The 24-hour sample ends at 09:30. The online scenario contains an eight-minute outage from 02:12 to 02:20. The offline scenario also shows an ongoing outage since 09:12. Uptime is derived from those outage intervals. Latency, handshake time, and the work waiting for the connection are sample values.

On desktop, connector discovery, recent events, and connection settings sit below the full-width health panel. On phones, the device branches form a two-column grid and the rest follows in reading order. The Replace and Remove confirmations explain what changes and how to recover.

Verified in the browser at 1440 × 900 and 390 × 844. The setup command, offline approval titles, and empty state also fit at 320 px. Vertical scrolling uses the kit’s colors, with overscroll disabled.
