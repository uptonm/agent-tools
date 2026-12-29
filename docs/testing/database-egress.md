# PostgreSQL transfer audit (UPT-515)

## What the measurements establish

An open Connectors tab alone can reproduce the **order of magnitude** of the reported burn. Its 20-second status refresh used the Activity query for 100 calls to display four. With one 8 KB portrait repeated in that result, 180 × 822,892 bytes is 148.1 MB/hour. The new query returned 9,048 bytes, or 1.63 MB/hour. The next largest reproducible cost was loading a week of worker prompts and reports for the Tasks list. A minute between changes would cost 98.1 MB/hour in the fixture. Neither calculation establishes which pages were open or how many calls ran in production.

PR #213 was merged before this audit. It stopped the Approvals cleanup loop in the browser fixture. It did not remove the above costs. Even with that guard, an identical queue pressure sample updated the settings row, giving Tasks a *different* version. We now retain the pressure sample without replacing unchanged settings.

## Reproduce

Run `bun test --timeout=30000 tests/database-egress.test.ts` in isolation. It counts bytes arriving on the local pg client streams after connection setup. This includes PostgreSQL DataRow, field descriptions and completion messages. It excludes connection setup, TLS, HTTP, requests to Postgres, provider traffic and any overhead at Neon's metering boundary. No statement arguments or row contents are logged. The test uses embedded Postgres, synthetic records and no live provider. Small variations come from timestamps and connection reuse. Values below are typical single observations unless marked as estimates. The test sets ceilings with headroom.

The fixture has 100 runs from the last day including four open, 12,000 bytes of saved instructions and 4,000 of report per run, 100 saved task approvals, 100 ended calls, 100 activity records, an 8,000-byte picture, 20 disconnected agents with similar pictures for the roster test, 50 specs of 12,000 characters, 50 messages and 50 notifications. The availability stress case has 1,000 observations. Inputs to the connector test are 12 KB each. The old Activity measurement used empty inputs, so its equivalent is a conservative baseline. The old run read uses the original full column shape. The one-file old estimate uses just the encrypted body size from the cold read. Removed projections were measured during development, including the old picture joins and the old health read.

## Rates by path

Decimal MB/hour = calls/hour × database bytes/call ÷ 1,000,000. These are component costs, not whole route totals. Do not sum alternative pages or overlapping rows. Idle means one open, settled tab after first paint, with no writes. The active example adds 60 separate changes or manual reloads per hour where applicable. For source-driven pages 240 is an upper scenario if checks and writes do not coalesce. Real timings depend on provider latency, drafts and scrolling.

| Path in apps/mcp | Calls/h idle, active | Bytes/call before → after | Idle MB/h before → after | Active MB/h before → after |
| --- | ---: | ---: | ---: | ---: |
| Connectors recent activity, db/activity.ts connectorCalls | 180, 240 | 822,892 → 9,048 | 148.12 → 1.63 | 197.49 → 2.17 |
| Connectors roster, connectors/usage.ts connectorAgents | 180, 240 | 174,074 → 9,101 | 31.33 → 1.64 | 41.78 → 2.18 |
| One hosted lookup per provider refresh, home-box/request.ts openHomeBox | 180, 240 | 67,177 → 786 | 12.09 → 0.14 | 16.12 → 0.19 |
| Tasks plan history, queue/overview.ts planLines | 0, 60 | 1,635,466 → 13,015 | 0 | 98.13 → 0.78 |
| Activity window, db/activity.ts listCalls | 0, 60 | 822,892 → 29,117 | 0 | 49.37 → 1.75 |
| Approvals day of ended requests, db/approvals.ts listEnded | 0, 60 | 830,522 → 38,819 | 0 | 49.83 → 2.33 |
| Specs one changed file, repo-texts/look.ts readRepo and db/repo-texts.ts saveFolder | 0, 60 | ≥803,823 → 2,119 + 16,886 | 0 | ≥48.23 → 1.14 |
| Task detail or tasks_get_task, db/queue.ts approvals, one issue | 0, 60 | 19,848 → 548 | 0 | 1.19 → 0.033 |
| Shared check except Specs and Notifications | 3,600, 3,600 | 313 unchanged | 1.13 | 1.13 |
| Specs and Notifications check, two digests | 3,600, 3,600 | 419 unchanged | 1.51 | 1.51 |
| Notification log, db/notifications.ts listNotifications | 0, 60 | 22,374 unchanged | 0 | 1.34 |
| Agent's sent messages, db/messages.ts listSent | 0, 60 | 46,302 unchanged | 0 | 2.78 |

One settled Connectors tab therefore projects **4.40 MB/hour** for its poll, roster and recent calls together, plus provider-specific reads. Each local lookup adds around 0.14 MB/hour at 180/h. Each independently visible tab has its own session-bound poller. Hidden tabs contribute **zero steady-state polls** after an in-flight request winds down. There is no shared cross-user or cross-tab data cache.

## Which work triggers which reads

- [Owner page freshness](page-freshness.md) lists the pages and their invalidation sources. The signed-in frame in `frame/freshness.tsx` has one single-flight timeout, a local stale-state interval, no database subscription and no second fetch from the interval. The owner-only no-store GET in `app/(modules)/freshness/route.ts` reads two counts, the global pause timestamp and the page digest. PostgreSQL aggregates version hints internally in `db/page-versions.ts` and `db/decisions.ts`. They can scan owner history on the server. The result size stays fixed. Scan cost belongs to SQL profiling. All ten checks must fit 600 protocol bytes and their JSON must fit 128 bytes on this fixture.
- Visibility, focus and online events request catch-up. A successful GitHub check can request another poll, at most about 180/h or 0.075 MB/h extra. Failures back off to 15 seconds. At 25 seconds without verification the frame warns. A different version can refresh once. A persistent mismatch stays visibly stale. An unchanged check never requests a database-driven reload. The iOS Home Screen return handler in `app/(modules)/back-again.tsx` can also open newly arrived news once after returning.
- Each accepted pull or keyboard Refresh uses `frame/refresh-page.ts` to verify the owner and rerender the current route and badges. Standalone pages use the router. No separate endpoint downloads the whole app. Background changes use the router without the manual indicator. The frame defers changes for interaction, reading and drafts. No timer or stale-state logic changed here.
- Approvals reads live waiting requests, unresolved and last-day outcomes, delegations and the selected detail. Pending requests need current permissions and connection checks per request. A large waiting set or a day of many decisions can still be expensive. The owner needs every pending item. The selected request and approval evidence remain intact. Activity needs inputs for search and its ledger, capped at 100 calls. Both surfaces now transfer a portrait once per agent per result. Activity detail reads the selected call and related calls. Notification detail reads one delivery and neighbors, the log at most 100. Sent messages return up to 50 with their requested words. Artifact files live in R2 (`artifacts/store.ts`), with no blob transfer through PostgreSQL page versions.
- Connectors status runs live inspections per connected service. Entry discovery without providers measured 621 bytes. Both detail sections share the current roster within one React render. Disconnected agents and their grants are excluded before fetching permissions. Agent detail loads one identity's permissions. Agents and presets still show the applicable roster and settings. Machines loads identities without permission tables (208 bytes in this fixture), fleet, workers and drains. Machines, Home Connection, Usage and connector status recheck their sources after 20 seconds. The availability page still reads its history. Usage history comes through the configured socket. Tool lookups retain revocation checks and omit availability history.
- Specs checks GitHub through `specs/check-source.ts` with a shared turn. The index needs headings, purpose paragraphs, section counts and diffs. Its metadata cost 7,834 bytes. On a cold process, summaries and search can require another 803,823 bytes of approved text. The existing owner/repo/blob cache in `repo-texts/opened.ts` gave zero additional body bytes on a repeat. A reader opens its specific copy. Changed trees now compare paths and IDs, then lock only touched paths, including deletions. The provider limits a folder to 300 files. A manual pull verifies GitHub before rendering.
- Tasks checks Linear every 20 seconds with `checkLinear` and compares its digest. Linear responses are external HTTP. Only a changed list requires another render. Task detail and settings also recheck their sources. A list render shares the open-run read with machine capacity, keeps the last seven days of routing and standing fields and scopes approvals to current issue IDs. The open workers' titles and live progress still require their encrypted data. Detail has at most 20 past builder runs. No worker approval or audit input was removed.

## Without a visible page

| Caller | Idle / busy example per hour | Bytes/call before → after | MB/h idle / busy before → after |
| --- | ---: | ---: | ---: |
| Queue fill, queue/look.ts fill | 0 / 60 | 1,635,466 → 546 | 0 / 98.13 → 0.033 |
| Settling check with no matching run, stayForSettling | 0 / 60 | ~67,000 → 1,592 | 0 / 4.02 → 0.096 |
| Agent authorization lookup, db/agents.ts findAgent with no saved grants | 0 / 600 | 981 unchanged | 0 / 0.59 |
| Watcher list, empty / ten pending | 4 / 4 | 7,666 / 79,424 | 0.031 / 0.318 |
| Watcher details, none / ten per pass | 0 / 40 | 17,385 | 0 / 0.695 |

The clock wakes every 15 minutes, with a daily fallback and extra queue looks on reports and answers. At four fills/h the projected history component drops from 6.54 MB to 0.0022 MB. The normal worker pass still reads active runs to act on them. Four synthetic open runs account for roughly 4 × 16 KB plus metadata per pass. Settling filters to merged runs and outstanding checkpoints before reading words, checking every 20 s for up to 200 s. Worker writes and pressure updates return acknowledgements or IDs. The low-queue check asks for at most one recent finish. Agent tool calls still read live grants and log Activity. Timing in Activity does not establish bytes. No queue throughput, SQL ranking or telemetry changes are included.

Watcher figures are means of three synthetic `callTool` invocations per case, including caller lookup and the normal Approvals tool path in `inbox/for-agents.ts`. One agent requested 1 KB Linear comments with Writes on Ask. A second had explicit approval reads. No GitHub connection was present. One waiting item gave 14,842 bytes/list. Four passes listing ten items and opening every one cost **1.01 MB/h**. A real pass may inspect GitHub, include pending spec diffs or use different tools. Even four cold reads of all 50 fixture bodies would add about 3.22 MB/h. Reaching 100 MB/h at four passes takes 25 MB/pass. The fixture gives no reason to reschedule the watcher. It is unchanged.

Other jobs in `jobs.ts` include due decisions, leftover specs, 15-minute health checks and daily cleanup, repository, rules and sign-in work. At 1,000 observations a full health lookup measured 66,803 bytes. Four probes/h with a second locked history read are roughly 0.53 MB/h. The optional daemon declares every minute and on demand. Its query in `db/daemons.ts` reads allowed capabilities and the tunnel binding. The token endpoint selects only current token fields. No real device, secret, provider account or production setting was used to size these paths. Their actual traffic, other agents' call rates and connection overhead remain unmeasured.

## Production reconciliation

The supplied alert and later report imply roughly 700 MB in under seven hours. The plan reset was at 2026-12-29 01:55:45 UTC. The first partial hour had no recorded transfer yet. There is no pre-reset attribution. This worker had neither Neon consumption access nor an authorized production database connection. No historical per-query byte profile was available. The rates above are scenarios, not a reconstruction or a measured account total.

Using existing consumption access, compare the project's hourly `public_network_transfer_bytes` for at least two complete UTC hours before and after deployment, excluding the reset and deployment buckets and waiting for reporting to settle. Divide byte totals by elapsed hours and 1,000,000. Match visible tab time, completed runs, tool counts and watcher passes as closely as possible. Separate a quiet hour from a busy hour. Compare the measured delta with the components above. A remaining gap needs aggregate request counts and connection churn for those same windows, without SQL parameters or row data. No billing or database setting change is needed.
