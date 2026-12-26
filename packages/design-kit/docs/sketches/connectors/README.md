# Connectors sketch

[UPT-354](https://linear.app/uptonm/issue/UPT-354) · [Desktop](desktop.png) · [Phone](phone.png)

The sample uses the current Connectors page’s account, named agent access, last-used time, and Home Connection information. Hosted and local groups use Tasks B’s tinted chips and rings to show how many connections are working.

GitHub comes first, with **Needs reauthorization**, the specific missing permissions, and one action. A connection missing a required permission is excluded from the working count. The local rows say **Waiting for Home Connection** while Home Connection is offline. The fix lives on the shared Home Connection alert.

Search filters by connector, account, or agent. The rings show the health of each full group.

From the repo root, run `bun run build:kit` and then `bun packages/design-kit/docs/sketches/connectors/serve.tsx`. Open the address printed by Bun. The controls illustrate where the live page would go. This sketch uses sample data and makes no service calls.

Checked in Chromium at 1440 × 900 and 390 × 844 CSS pixels. All rows remain reachable with vertical scrolling, with no clipped text or horizontal scrolling. The 390 × 1520 phone capture shows the whole list in one image.
