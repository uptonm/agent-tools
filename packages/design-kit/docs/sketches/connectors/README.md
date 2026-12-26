# Connectors sketch

[UPT-354](https://linear.app/uptonm/issue/UPT-354) · List [desktop](desktop.png) and [phone](phone.png) · GitHub detail [desktop](detail-desktop.png) and [phone](detail-phone.png)

**Needs you** leads with two incidents. GitHub needs reauthorization and names its missing grants. One Home Connection outage accounts for all six waiting local services. Open the incident to see their rows. The health strip accounts for all 14 connectors, while the working list shows named agent marks, required grant coverage, and last use.

The GitHub detail pairs missing and granted permissions with the tools each affects. Recent calls show the two grant failures alongside successful reads. The affected agents and connection actions have their own sections. Counts, calls, grants, and agent assignments are sample data. Add `?disconnected=1` to the GitHub detail URL to see the Connect state.

From the repo root, run `bun run build:kit` and then `bun packages/design-kit/docs/sketches/connectors/serve.tsx`. Open the address printed by Bun. Search matches connector, account, or agent, including connectors inside the collapsed Home Connection incident. The sketch makes no service calls.

Checked the list and detail in Chromium at 1440 × 900 and 390 × 844 CSS pixels. The taller phone images show the full pages.
