# From a spoken request to a confirmed action

[UPT-434](https://linear.app/uptonm/issue/UPT-434) · Research only, December 2026. Mike has yet to approve implementation.

The reported voice request spent about 18 seconds in five successive stages, before counting the agent's thinking time. A faster search alone would still leave separate trips to look up the target, act and verify. Measure how often the first search gives the agent everything it needs, how many trips it makes and when the requested change is observable.

## Decisions for Mike

| Decision                | Recommendation                                                                                                                                                                                            |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What counts as fast?    | Use the voice client and model from the original call, pin their versions and aim for p95 within five seconds per unambiguous Allow prompt through confirmed effect. Report speech reply time separately. |
| What counts as success? | Require the cross-service suite below, including a blind lookup and safe stops. Reject any wrong target, duplicate write or unauthorized disclosure even if fast.                                         |
| What to approve first?  | After a baseline, try one owner-enabled, discoverable Spotify-to-Sonos action. Require a separate go-ahead for bounded batches, then saved recipes. Defer scripts.                                        |
| What happens at Ask?    | Stop the whole run. Show the exact resolved call. Never repeat a write when collecting its approval result.                                                                                               |
| Who can share?          | Let authorized agents draft privately. Mike publishes an exact revision to named agents. Defer a separate owner editing UI.                                                                               |
| What can be remembered? | Allow short-lived server-side hints for account and room names and explicit defaults, subject to current read access. Keep private content out.                                                           |

## How to tell if it works

Use synthetic services with fixed IDs, a fixed clock and time zone, and a separate observer of service state. Give each fresh agent only its normal MCP entry point and a recorded prompt. Keep expected tools, IDs and the observer hidden. Reset service state and conversation between trials. Randomize order and include held-out paraphrases. Run the same inputs and permissions before and after each change.

| Spoken prompt                                                   | Evidence required in the fixture                                                                                                                      |
| --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| “Pause the music in the study.”                                 | The study coordinator reports paused. An unrelated group keeps playing.                                                                               |
| “Play Blue Kite by Juniper in the den.”                         | The unique recording's URI is current and transport is playing on the intended group. Queue membership alone is insufficient.                         |
| “Play the song from the closing scene of Paper Bay in the den.” | A separate fixture lookup identifies Blue Kite. Include that lookup in elapsed time and trip count, then require the same playback proof.             |
| “Move the design review tomorrow to three.”                     | The one matching calendar event keeps its ID, duration and attendees and starts at 3 pm local time under the fixture's explicit afternoon preference. |
| “Mark the broken export issue in Linear as in progress.”        | A unique issue in the fixture workspace has the expected state ID.                                                                                    |
| “Add the bug label to issue twelve in our demo repo.”           | The intended GitHub issue gains the label exactly once and retains its other labels.                                                                  |
| “Move the design review tomorrow to three.” (two reviews)       | Ask which review. Neither event changes.                                                                                                              |
| “Play Blue Kite in the den.” (two artists)                      | Ask which recording. No playback or queue change.                                                                                                     |

For each trial start at the final audio sample. Stop when the client receives authorized evidence of the effect. Check that evidence against the observer. Record model time, each client round trip including discovery and verification, underlying tool count, first-search rank, correctness and elapsed time. Count simultaneous requests individually and record sequential stages separately. An acknowledgement without proof is unconfirmed. Keep failures and timeouts in the denominator. Report median, p95 and sample count per prompt over at least 100 trials per condition. Separate fresh server processes from warm ones and first sessions from repeat sessions. A fake run establishes correctness and controlled timing. Hosted performance needs its own authorized measurement.

Repeat with a required step Off, on Ask, denied, and revoked between steps. Check exact approval contents, Activity and result filtering. For Ask and ambiguity, report time to a safe stop, human wait and time after the answer separately. Require zero premature or unrelated writes. Repeat with stale room data, changed accounts, duplicate resumes and lost write responses.

## What the December 27 spike measured

These results come from commit `820c2cca`. They have not been rerun against the hosted service.

[MCP](../../apps/mcp/app/api/mcp/route.ts) resolves the caller before creating a server for each POST. Search-mode clients see `find_tools`, `call_tool` and approval lookup. In other modes, handmade tools can be listed directly and generated API tools stay behind discovery. `call_tool` unwraps a name into the same dispatch as a direct call. [Discovery](../../apps/mcp/calls/toolboxes-for.ts) first loads connected services and builds a list of tools on Ask or Allow. Connected service checks query connection, saved-field and Home Connection metadata concurrently. The offered-service branch can query saved fields again. The API loader skips services with no applicable grants. For a granted service it materializes every generated tool on first use, including Zod inputs, JSON Schemas and connector presentation overrides, then caches the result per process. `tools/list` can pay this cost before the first search. [API loader](../../apps/mcp/access/api-catalog.ts), [connection checks](../../apps/mcp/calls/connected.ts)

[Ranking](../../apps/mcp/calls/find-tools.ts) is local lexical scoring. It boosts exact names and rare terms, gives names more weight than descriptions, gives generated tools half weight on word matches, and tests token equality, plurals and prefix/suffix matches. It caches token arrays but still builds string cache keys and scans every visible tool for each query word, even for exact names. It sorts all matches, then returns eight full schemas, up to 40 more names and a remaining count. Search calls neither a model nor a connector.

Local Bun 1.5.0 on Linux, AMD Ryzen 9 9955HX, repo's embedded Postgres fixture and the actual MCP POST handler with a fixture Agent Tools agent token. Five connected services and broad versioned API group grants exposed **4,721** real tools, including **3,199** Cloudflare API definitions. Each warm row uses 105 sequential samples across seven queries. Stage timings overlap and come from separate measurements.

| Local measurement                           |  Median |     p95 |
| ------------------------------------------- | ------: | ------: |
| Signed-in agent lookup and permission load  |  7.2 ms |  9.4 ms |
| Connected service lookup                    |  1.6 ms |  5.4 ms |
| Connected and permission-filtered tool list |  4.0 ms |  7.0 ms |
| Ranking                                     | 38.0 ms | 61.4 ms |
| Top results shaping and serialization       | 0.09 ms | 0.16 ms |
| MCP POST through response parse             | 48.2 ms | 68.4 ms |

Three first POSTs took **460–493 ms** in fresh processes after app imports, fixture setup and an initial DB sign-in. The route fixture pre-imported generated definition modules to seed its group grants. A second probe with **4,899** visible tools included Discord and separated imports from tool construction. Across three runs each, lazy imports alone took **30–33 ms**, the first API load with imports took **355–403 ms**, and loading with the definition modules already imported took **324–343 ms**. The initial app and benchmark imports took **202–258 ms** in that probe. Local cold measurements are ranges with small samples. They exclude hosted startup, remote Clerk and Neon latency, MCP client transport and model time. These measurements explain a local cold penalty of hundreds of milliseconds. The reported 2.4–4.2 seconds still needs a hosted trace. The issue's 2.4-second span also lists web lookup alongside discovery.

The query “play music Spotify speaker” missed both `spotify_search` and `sonos_play_uri` in the eight full results. Naming `spotify_search sonos_list_players` ranked those two named tools first and second. A cold agent cannot be expected to know those names.

## Discovery and session context

Measure hosted `find_tools` from client send through parsed response against **p95 below 500 ms**. Split exact and natural queries, typical and broad grants, cold and warm instances. Trace transport, startup, authentication, permission and connection reads, catalog construction, ranking and serialization. Record durations and counts without prompts, inputs or results. Track the fraction of prompts with all required schemas in the first eight alongside latency.

Keep the catalog behind discovery. Precompute searchable metadata and exact-name lookup per deployment, including API versions and presentation overrides. Filter by current access before scoring, counting or revealing names. Construct executable definitions only for selected tools. Test action and service wording against held-out queries before adding a more complex index.

Share a server-side cache across instances, partitioned by owner, agent, connection, account and access revision. Deliver authorized hints once per session. Invalidate on access, connection or default changes and expire hints after a short interval. On missing or uncertain versions, reload. Never reuse an approval or infer a grant from a cache hit. Refresh target identity and group membership before acting.

## Proposed sequence after approval

1. **One composite action.** Use [track search](../../packages/spotify/operations/search.ts) with title and artist. Require one exact recording and reject incomplete results that cannot establish uniqueness. [Playback](../../packages/sonos/operations/play/play-uri.ts) already resolves the room and coordinator, saving a player-list trip. Show queue replacement and group impact before confirmation. Distinguish accepted playback from a separately authorized and logged now-playing check. If proof is unavailable, say so. Keep external identification in the blind trial.
2. **Bounded batches.** Accept a finite acyclic list of known tools, typed references to earlier visible results and explicit selectors such as one exact match. Validate size and step bounds before execution. Serialize writes. Start sequentially so no later work passes an Ask. Queue work at runtime limits under the owner's concurrency setting. Stop on failure, preserve completed effects and reconcile unknown outcomes before retry. Exclude nested batches, approval administration and machine-only tools. Consider scripts only for a demonstrated gap and with a separate isolated worker using the same checked gateway.
3. **Versioned recipes.** Store owner, author, immutable graph, contracts and tool versions separately from run progress. Review all agent-authored text and constants before sharing. Start each new revision Off and pin runs to the reviewed revision. Keep credentials out of drafts. Minimize and expire encrypted intermediate results.

For all three, the outer grant is an additional gate. Check known Off steps before any write. Refresh the caller and permissions at each step and use [the existing gateway](../../apps/mcp/calls/call-tool.ts) for Off, Ask, Allow, per-write confirmation, [filtered output](../../apps/mcp/calls/heard.ts) and Activity. Only bind values the agent can read. A wrapper must never invoke connector operations directly.

On Ask, return the [approval request](../../apps/mcp/approvals/request.ts) for that concrete step. Approval can execute the call itself. Consume its [result](../../apps/mcp/approvals/answer.ts) once under current access. The pilot can end at that handoff. Durable batches need atomic resume tied to owner, agent, version and step, with fresh connection and permission checks. Denial or expiry ends the run.
