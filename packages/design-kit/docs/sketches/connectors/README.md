# Connectors sketch

[UPT-354](https://linear.app/uptonm/issue/UPT-354) · List [desktop](desktop.png) and [phone](phone.png) · GitHub detail [desktop](detail-desktop.png) and [phone](detail-phone.png)

The 14-connector sample uses compact rows that show the account, agent count, last-used time, and status. Selecting a row opens a separate connector page. The GitHub example shows the account, named agents, app permissions, available tools, and the tools blocked by missing permissions. The connected sketch shows Disconnect. Add `?disconnected=1` to the GitHub detail URL to see the Connect state.

GitHub stays first with **Needs reauthorization**, named missing permissions, and one **Reauthorize** action. The Local group explains the waiting state once in its offline banner. Search matches connector, account, or agent. The group rings report overall health.

From the repo root, run `bun run build:kit` and then `bun packages/design-kit/docs/sketches/connectors/serve.tsx`. Open the address printed by Bun. The sketch uses sample data and makes no service calls.

Checked both routes in Chromium at 1440 × 900 and 390 × 844 CSS pixels. The full list fits at 1440 × 900. The taller 390px captures show the full list and the full GitHub detail page.
