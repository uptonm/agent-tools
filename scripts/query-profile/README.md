# UPT-490 SQL query profile

## Available evidence

For December 27, 2026 UTC, Vercel's production function duration was 10.90 s at p95. The production OpenTelemetry span metric returned no points for that window. The app records elapsed time around tool execution in [log-call.ts](../../apps/mcp/calls/log-call.ts), which includes external service time and cannot attribute time to SQL. The [database client](../../apps/mcp/db/client.ts) has no statement timers.

Vercel lists an existing Neon integration for Agent Tools. The statement census, production query ranking and share of total DB time remain unmeasured. The Vercel CLI exposes integration information and route-level timing. The Neon console's built-in Query performance view can show normalized statements, frequency and execution time without installing an extension in the app database. [Neon query monitoring](https://neon.com/docs/introduction/monitor-query-performance)

## Collect the census

Use a fixed UTC window and include every app database and compute that served it. Record the sources and filters and preserve the total before selecting the queries to investigate. With an existing connection and an already accessible `pg_stat_statements` installation, read numeric counters at both ends of the window. Connect with an existing role that can see the application statements. For example, run the following in the app database with the application role, with the function resolved in its installed schema.

```sql
BEGIN READ ONLY;
SELECT stats_reset, dealloc FROM pg_stat_statements_info;
SELECT s.queryid::text, s.calls, s.total_exec_time, s.rows
FROM pg_stat_statements(false) AS s
WHERE s.dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
  AND s.userid = (SELECT oid FROM pg_roles WHERE rolname = current_user)
  AND s.toplevel AND s.queryid IS NOT NULL;
ROLLBACK;
```

Subtract the starting counters from the ending counters. Reject windows with a reset, eviction, or disappearing or decreasing counters. Use top-level execution time consistently so nested statements are counted once. Exclude the census collection itself if it is counted. If using the console, record its time window and scope and whether it covers all statements. A top-N view can support a ranking of the visible subset. Its subtotal cannot establish a share of all DB time.

Map each ID to source-controlled paths and symbols. Use compiler-generated SQL with bind placeholders to match shapes, accounting for changing IN-list sizes, optional clauses, and different result projections. Link repeated calls to a single request on synthetic runs or through existing safe app traces before calling them N+1. Keep the repeated-call count and group with the source call sites. Keep SQL text and parameters out of the input and output.

The `rows` counter is rows retrieved or affected, depending on the statement. Use existing statement timing samples for p50/p95 and max. A cumulative mean and standard deviation cannot recover percentiles, and a max since reset need not be a max in the chosen window. Leave unavailable fields null. For synthetic or staging-scale fixtures only, run `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` with made-up values. Count rows examined at scan nodes including rows filtered there and account for node loops. Report scan and sort nodes observed on that fixture separately from production observations. Use measured DB payload bytes when available and identify the measurement boundary. A JSON serialization of a synthetic result is a local size estimate, and page or buffer counts cannot provide payload bytes. Leave per-shape wait time null unless the source can attribute it.

## Compare the census to the profile

Run `bun scripts/query-profile/index.ts < profile-input.json`. The input has a source (`postgres-statements`, `neon-monitoring`, or `synthetic`), UTC `from` and `to` timestamps, an independent `census` array of query IDs, counts, rows and total DB milliseconds, and a `details` array with source call sites and measurements. See [the fixture](../../tests/query-profile.test.ts) for the fields. Use one observation per query ID and record measurement provenance alongside the input. All count and size fields are totals for the measured window, except `repeatedWithinRequest`, which counts executions in an observed group. The report ranks by total time, rows, and measured bytes separately. It exits 2 for missing or extra shape IDs and keeps the full census in the DB-time denominator. A separate omission test intentionally removes the busiest shape from the details.

## Synthetic plans

On a fresh local Postgres database with the repository migrations, 50,000 generated decisions had one common kind, distinct subjects and 1 KiB context strings. The selected owner had 20,000 decisions, including 2,000 waiting. After updating planner statistics, each shape ran once as a warmup and 30 times with `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`. Timing uses Postgres execution time. Result sizes are local JSON serialization estimates for one response.

| Shape                     | Total DB ms | Share of this run |    p50 / p95 / max ms | Scanned / returned per call | JSON bytes per call | Plan                       |
| ------------------------- | ----------: | ----------------: | --------------------: | --------------------------: | ------------------: | -------------------------- |
| Waiting decision list     |      346.69 |            61.28% | 11.68 / 12.74 / 13.19 |              50,000 / 2,000 |           3,132,894 | Sequential scan, sort      |
| Unfinished-decision count |      219.08 |            38.72% |   7.05 / 9.65 / 10.15 |                  50,000 / 1 |                  15 | Sequential scan, aggregate |

The list returned every matching fixture row and reading the full records dominated result size. Both statements examined the same number of rows in this fixture, despite returning very different amounts of data. The synthetic run used equal call counts. Production call rates, wait time, request grouping and plans at the live data distribution remain unknown.

## First shapes to check in the census

These are source-level leads, in investigation order. Their production cost is unknown.

| Order | Shape and call sites                                                                                                                                                                                    | Evidence to validate                                                                                                                                                    | Fix to consider after measurement                                                                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1     | Decision lists in [db/decisions.ts](../../apps/mcp/db/decisions.ts#L676), called by [decisions/look.ts](../../apps/mcp/decisions/look.ts#L426)                                                          | Owner, kind and status filters, ordered by creation or change time. Waiting and answered lists omit a limit and read full records. Per-item lookups may multiply calls. | Measure pagination, narrower projection and shared lookups for the page list.                          |
| 2     | Run lists in [db/queue.ts](../../apps/mcp/db/queue.ts#L1316), called by [queue/overview.ts](../../apps/mcp/queue/overview.ts#L168) and [queue/look.ts](../../apps/mcp/queue/look.ts#L818)               | Owner filter with active-or-recent predicate, ordering and full records. The time filter leaves an unrestricted active set.                                             | Measure a narrower projection and separate active and recent reads under the same ordering guarantees. |
| 3     | Completed tasks by plan in [db/queue.ts](../../apps/mcp/db/queue.ts#L1495), called by [queue/overview.ts](../../apps/mcp/queue/overview.ts#L390) and [queue/look.ts](../../apps/mcp/queue/look.ts#L792) | Historical grouped distinct count without a time bound. Small result sets can still scan substantial history.                                                           | Compare the measured plan with a targeted index or a maintained count if history dominates.            |
| 4     | Unfinished-decision check in [db/decisions.ts](../../apps/mcp/db/decisions.ts#L446)                                                                                                                     | An existence check counts all qualifying rows without a limit.                                                                                                          | Measure an existence query if this shape accounts for material time.                                   |

Use the census to replace this order with cumulative DB time and use page latency to prioritize fixes among the measured offenders. A production ranking covering most total DB time still requires the Neon statement census. Exact percentiles, payload measurements and request grouping may require separate evidence. Any production instrumentation, extension, plan change or new credential requires Mike's decision.
