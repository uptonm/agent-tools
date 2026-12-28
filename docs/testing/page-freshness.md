# Owner page freshness (UPT-473)

The signed-in frame checks its waiting count, pause indicator, and the open page's owner-scoped database version once a second. The route returns only counts, a pause flag, a timestamp and a version. The target from a committed database change to paint is about two seconds. A failed check shows “Updates paused. Reconnecting…” and retries with backoff. A foreground tab without a successful check for 25 seconds shows the same warning. Hidden tabs suspend checks and catch up when visible.

The page refresh button and a single downward pull from the top of the outer scroller request the same refresh. The pull leaves the page in place. Touches from code, controls, dialogs, or inner scrollers do not start it. Editing and open dialogs defer application. A scrolled view shows “Changes available” and lets the owner apply the update explicitly. At the top, automatic updates can put a new row first after the current interaction ends. The browser retains the page and its scroll position during refresh.

| Surface                                                        | Data that invalidates the view                                                                                                       | Foreground target and visible fallback                                                                                                                                                        |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sidebar and phone menu                                         | PostgreSQL waiting count and global pause                                                                                            | About 2 s. Reconnecting warning after a failed check.                                                                                                                                         |
| Approvals and Messages, including request detail and bulk view | PostgreSQL requests, decisions, and effective expiry                                                                                 | About 2 s. Changes available while reading or editing. Messages are shown in Approvals.                                                                                                       |
| Activity and call detail                                       | PostgreSQL calls, caller identities, and saved approval answers                                                                      | About 2 s. Changes available while reading or editing.                                                                                                                                        |
| Agents, presets, and access detail                             | PostgreSQL agent, profile, access, and sign-in changes                                                                               | About 2 s. Changes available while reading or editing.                                                                                                                                        |
| Connectors, add, and connector detail                          | PostgreSQL connector configuration, use, and access. Service status from each connected provider.                                    | About 2 s for PostgreSQL. Service status rechecked after 20 s. The status surface can show waiting, offline, or an error, and a slow refresh shows Reconnecting.                              |
| Machines, machine detail and guard                             | PostgreSQL registrations, power signals, cordons, drains, and runs. Machine resources and model information from Beszel and T3 Code. | About 2 s for PostgreSQL. Provider views rechecked after 20 s. Beszel samples older than 25 s are labeled stale. The page reports unavailable resources when a provider cannot answer.        |
| Home Connection and setup detail                               | PostgreSQL setup and health state. Authenticated hello and local connector reads through Home Connection.                            | About 2 s for PostgreSQL. Current status rechecked after 20 s. The page shows checking, offline, or an error when the source cannot answer.                                                   |
| Specs index, reader, and diff                                  | PostgreSQL spec copies and decisions. GitHub file and review state.                                                                  | About 2 s for PostgreSQL. GitHub observation starts after 20 s, using the existing shared copy and turn. An unverified copy is marked at 25 s and a partial or failed read shows its problem. |
| Usage                                                          | PostgreSQL socket settings. T3 Code usage history and provider limit snapshots through Home Connection.                              | About 2 s for settings. Socket rechecked after 20 s. The age of the returned snapshot is independent of the socket's availability. A snapshot older than 25 s is labeled stale.               |
| Notifications, detail, and settings                            | PostgreSQL delivery history, messages, and devices                                                                                   | About 2 s. Changes available while reading or editing.                                                                                                                                        |
| Tasks, detail, and settings                                    | Existing Linear issue checks and PostgreSQL task state. T3 Code data in the settings view.                                           | Linear is checked every 20 s. Unsuccessful checks or 25 s without verification show a warning. The existing Tasks queue remains in place until the Queue page rollout.                        |

The 20-second cadence leaves time for a provider to answer before the 25-second stale threshold. The check does not make third-party caches update themselves. The page reports the age of Usage snapshots even when the usage socket answers successfully. Home Connection's historical health observations have their own sampling cadence. The current online status comes from the authenticated hello.

## Synthetic browser proof

Run `bun scripts/pull-request/sample/freshness.ts` after committing the change. The fixture builds the commit, runs all providers on a private loopback network, and measures the time from a synthetic write to visible content. It covers phone at 390 px and desktop at 1440 px. Report each measurement with the commit that was actually tested. The break-and-recover checks block the freshness route, wait for the warning, restore the route, and recover using the pull gesture on phone or Refresh on desktop.

### Measured on the synthetic fixture

The following change-to-visible times were recorded on `5c55c80b`. Each mutation ran after the page had started checking for updates.

| Surface                          |  390 px | 1440 px |
| -------------------------------- | ------: | ------: |
| Agents list, profile rename      |  1.34 s |  0.83 s |
| Agent detail, profile rename     |  0.20 s |  1.44 s |
| Activity list, call duration     |  1.34 s |  1.34 s |
| Call detail, call duration       |  1.32 s |  1.32 s |
| Machines, worker capacity change |  1.29 s |  1.29 s |
| Approvals, incoming question     |  1.45 s |  1.45 s |
| Notifications, incoming question |  1.45 s |  1.46 s |
| Notification detail, opened time |  1.30 s |  1.30 s |
| Usage socket report              | 20.82 s | 20.82 s |
| Home Connection tunnel outage    | 19.60 s | 19.60 s |
| Connectors, tunnel outage        | 20.13 s | 20.13 s |

The synthetic GitHub push did not appear by the 30-second assertion in that run. Both widths showed “GitHub may be out of date.” The original foundation run showed a Linear edit in 18.56 s and a badge update in 1.38 s. Its Queue update took 2.47 s against the roughly two-second target.
