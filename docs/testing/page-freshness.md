# Owner page freshness (UPT-473)

The signed-in frame checks its waiting count, pause indicator, and the open page's owner-scoped database version once a second while active. After a minute without input or a change in those values, checks run every ten seconds, or sooner for a provider deadline. Focus, visibility, reconnect and the first interaction after idle request an immediate check. The route returns only counts, a pause flag, a timestamp and a version. The active target from a committed database change to paint is about two seconds. In a quiet visible tab allow ten seconds to start the next check, plus network and render time. A failed check shows “Updates paused. Reconnecting…” and retries with backoff. A foreground tab without a successful check for 25 seconds shows the same warning. Hidden tabs suspend checks and catch up when visible.

If a render still hasn't caught up to the same version after an automatic refresh, the page shows “This page may be out of date.” It keeps checking, can refresh for a different version, and still lets the owner refresh by hand. Approvals clears expired contents and captures its page version before reading the inbox. Cleanup leaves already cleared rows alone. GitHub checks leave the page version alone when they find the same problem again.

The keyboard-accessible Refresh button and a single downward pull of 90 CSS pixels from the top of the page request the same refresh. The shared wrapper reveals a compact indicator above the page as both move with resistance. A short or cancelled pull closes it. Touches from code, controls, menus, dialogs, or inner scrollers do not start it. An unsaved draft or an open dialog defers the refresh. A scrolled view shows “Changes available” and lets the owner apply the update explicitly. At the top, automatic updates can put a new row first after the current interaction ends.

Manual refresh shows an indicator while the current route rerenders. The refreshed frame includes the waiting count and pause flag, even when polling is unavailable. If the request fails, the wrapper closes the indicator and offers to retry. Background renders do not show the pull indicator. The reconnecting warning stays available while the polling outage continues.

The signed-in frame refreshes through an owner-checked action. Public standalone pages use the client router. Next can reopen the document for a missing address, where there is no draft to preserve.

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

Run `bun scripts/pull-request/sample/freshness.ts` after committing the change. The fixture builds the commit, runs all providers on a private loopback network, and measures the time from a synthetic write to visible content. It covers phone at 390 px and desktop at 1440 px. Report each measurement with the commit that was actually tested. Run `bun scripts/pull-request/sample/freshness.ts refresh` for the UPT-474 browser matrix. It uses the screenshot catalog to check the same pages at both widths. The checks block the freshness route and keep it blocked while the phone gesture or keyboard Refresh requests a new render. A separate check changes an approval while polling is blocked, then verifies that the approval and its navigation badge both update after a pull.

Run `bun scripts/pull-request/sample/freshness.ts settling` for UPT-512. It checks Approvals in light and dark at both widths, with an old, cleared request in the database. It watches seven unchanged polls, changes a waiting request, then pulls to refresh on the phone or uses the Refresh button on desktop. On Agents, it also checks a persistent version mismatch, hiding and showing the page, and network recovery with a fake browser clock.

Run `bun scripts/pull-request/sample/freshness.ts pull-wrapper` for UPT-514. It captures Approvals idle, pulling, ready, refreshing, reset and failure using browser-generated touch input at 390 px and 1440 px in light and dark. The phone pictures simulate the top and bottom safe-area insets. It also checks retry, nested and scrolled surfaces, cancellation, draft preservation, keyboard refresh, and the UPT-512 settling cases.

### Measured on the synthetic fixture

The following change-to-visible times were recorded on `171e6702` with the fixture running at wall-clock speed. Each mutation ran after the page had started checking for updates.

| Surface                                   |  390 px | 1440 px |
| ----------------------------------------- | ------: | ------: |
| Agents list, profile rename               |  1.33 s |  1.33 s |
| Agent detail, profile rename              |  0.29 s |  1.50 s |
| Activity list, call duration              |  1.37 s |  1.35 s |
| Call detail, call duration                |  1.33 s |  1.33 s |
| Machines, worker capacity change          |  1.30 s |  1.30 s |
| Approvals, incoming question              |  1.50 s |  1.50 s |
| Approvals and phone menu, request decided |  1.37 s |         |
| Notifications, incoming question          |  1.50 s |  1.51 s |
| Notification detail, opened time          |  1.32 s |  1.32 s |
| Usage socket report                       | 20.57 s | 20.57 s |
| Home Connection tunnel outage             | 20.75 s | 20.76 s |
| Connectors, tunnel outage                 | 20.86 s | 20.86 s |
| Specs, GitHub push                        | 20.53 s | 21.53 s |
| Tasks, Linear change                      |         | 15.80 s |

All nine sampled routes at both widths showed the reconnecting warning when their check was deliberately broken. Recovery took 81–160 ms from the phone gesture and 29–49 ms from the desktop click.

The foundation retest on `bf20e4bd` showed the approval and waiting badge change in 1.37 s at 390 px, the Linear change in 14.58 s at 1440 px, and the current Tasks queue pause in 0.82 s at 1440 px. It also verified an unsaved search draft, suspension in a hidden tab, immediate catch-up when visible, and recovery after deliberately blocking polling. The earlier Queue timing of 2.21 s began at the writer's click and included its navigation. The 0.82-second measurement starts at the synthetic database write.
