# Home Connection

Design sketch for [UPT-356](https://linear.app/uptonm/issue/UPT-356). Built with the kit and sample data for visual approval.

- [Desktop at 1440 × 900](desktop.png)
- [Phone at 390 × 844](phone.png)

From the repository root, run `bun packages/design-kit/docs/sketches/home-connection/serve.ts` and open the address it prints. Restart after editing the sketch. Add `?scene=setup`, `?scene=offline`, or `?scene=outdated` to preview those states. Controls use sample data.

The overview shows the private tunnel, which local connectors answer, and the connectors the machine at home can look for. The ring counts answering connectors. On desktop, connection details sit beneath the main card, at the same depth as the navigation. On smaller screens, use the Details tab for the connection address, version, last seen time, and locks.

The page scrolls vertically with overscroll disabled. Terminal commands wrap by default. Turn off Wrap lines to scroll within a command.
