# Home Connection

Design sketch for [UPT-356](https://linear.app/uptonm/issue/UPT-356). The kit renders sample data for visual review.

| View                  | Desktop, 1440 × 900              | Phone, 390 × 844             |
| --------------------- | -------------------------------- | ---------------------------- |
| Online                | [Desktop](desktop.png)           | [Phone](phone.png)           |
| Offline and waiting   | [Desktop](offline-desktop.png)   | [Phone](offline-phone.png)   |
| Home Assistant detail | [Desktop](connector-desktop.png) | [Phone](connector-phone.png) |

From the repository root, run `bun packages/design-kit/docs/sketches/home-connection/serve.ts` and open the printed address. Restart after editing. Add `?scene=offline`, `?scene=setup`, or `?scene=outdated` to preview those states. Select a local connector row to open its detail page.

The header shows status, last seen, and Check now. The inline path marks the broken tunnel in the offline preview, above sample scheduled and local work waiting for the connection. Details sit beneath the main card on desktop and follow the overview on smaller screens. The Replace and Remove confirmations explain what changes and how to recover.

Terminal commands wrap. Vertical scrolling uses the kit’s colors, with overscroll disabled.
