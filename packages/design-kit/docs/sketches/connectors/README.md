# Connectors sketch

[UPT-354](https://linear.app/uptonm/issue/UPT-354)

| View                                  | Desktop                        | Phone                      |
| ------------------------------------- | ------------------------------ | -------------------------- |
| Connected services                    | [Desktop](desktop.png)         | [Phone](phone.png)         |
| GitHub permission and account details | [Desktop](detail-desktop.png)  | [Phone](detail-phone.png)  |
| Nothing connected                     | [Desktop](empty-desktop.png)   | [Phone](empty-phone.png)   |
| Loading                               | [Desktop](loading-desktop.png) | [Phone](loading-phone.png) |
| Add a connector                       | [Desktop](add-desktop.png)     | [Phone](add-phone.png)     |

**Needs you** starts with GitHub's missing Actions and Deployments grants. A separate Home Connection incident accounts for all six waiting local services. The health strip links to each working connector or the relevant incident. Working rows show which agents can use a service, required grants, calls today, and last success. Recent connector activity shows calls across services.

GitHub detail pairs grants with the tools they affect, shows recent calls, and groups blocked and unaffected agents. On phones, opening a connector takes the whole screen. Permission, activity, agent access, and account sections stack in reading order, with Connectors in the breadcrumb.

Akira reviewed the incident-first layout against Tasks B and asked for quieter colors, named provider marks, and recent activity. The sketch carries forward the design-kit color pass from `1b19523b`. Claude and Codex marks come from the Tasks sketch, with their source license in `harnesses/`.

## Open the sketch

From the repo root, run `bun run build:kit` and `bun packages/design-kit/docs/sketches/connectors/serve.tsx`. Open the address that Bun prints. The sketch uses sample data. Reauthorize, Connect, and Disconnect illustrate the existing actions.

| Path                                | View                                        |
| ----------------------------------- | ------------------------------------------- |
| `/connectors`                       | Connected services and search               |
| `/connectors?state=empty`           | First visit, with a link to the Add catalog |
| `/connectors?state=loading`         | Loading skeleton                            |
| `/connectors/add?state=empty`       | Searchable catalog                          |
| `/connectors/github`                | GitHub permission and account details       |
| `/connectors/github?disconnected=1` | Connect state                               |
| `/home-connection`                  | The six connectors waiting on the outage    |

Verified in Chromium at 1440 × 900, 390 × 844, and 320 × 844 CSS pixels. The list, catalog, incidents, and details fit without horizontal scrolling, clipping, or overlap. Search matches connectors, accounts, agents, and missing grants. The browser checks also exercised the empty-to-add-to-connect path and the GitHub reauthorization link into permission details. The captures expand vertically to show the full content.
