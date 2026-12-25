# Agent Tools as an agent

Plan for approval. The inventory is from `api-tools` at `d8ba710`.

## What runs outside the tool gate today

| Where | Fixed right needed |
| --- | --- |
| Worker starts, polls, messages, stops and model lookups, including Tasks controls and saved answers. [workers/index.ts:7](../apps/mcp/workers/index.ts#L7), [queue/look.ts:91](../apps/mcp/queue/look.ts#L91), [queue/overview.ts:218](../apps/mcp/queue/overview.ts#L218), [queue/kinds.ts:255](../apps/mcp/queue/kinds.ts#L255), [queue/merge.ts:110](../apps/mcp/queue/merge.ts#L110) | T3 Reads `orchestrator_capabilities`, `t3_environment_read`, `t3_project_list`, `t3_thread_list`, `t3_thread_read`. T3 Writes `t3_thread_launch`, `t3_thread_send`, `t3_thread_interrupt`. |
| Queue ticks, daily reconciliation, Tasks views, plan approvals and worker follow-ups. [queue/linear.ts:20](../apps/mcp/queue/linear.ts#L20), [queue/look.ts:452](../apps/mcp/queue/look.ts#L452), [queue/runs.ts:95](../apps/mcp/queue/runs.ts#L95), [queue/report.ts:165](../apps/mcp/queue/report.ts#L165) | Linear Reads open and selected projects and their issues. Writes create a follow-up issue and move a task between unstarted, started and completed. |
| Report validation and the queue’s reader, merge and main-branch checks. [queue/github.ts:43](../apps/mcp/queue/github.ts#L43), [queue/report.ts:120](../apps/mcp/queue/report.ts#L120), [queue/merge.ts:251](../apps/mcp/queue/merge.ts#L251), [queue/merge.ts:433](../apps/mcp/queue/merge.ts#L433) | GitHub Reads PRs, workflows, checks and changed paths. Writes rerun failed checks, merge the checked head and revert the queue’s own merge. Keep repo-scoped GitHub permissions. |
| Daily Specs scan, refresh before worker start and on-demand reads, plus retries of saved Specs decisions. [repo-texts/daily.ts:13](../apps/mcp/repo-texts/daily.ts#L13), [repo-texts/for-agents.ts:19](../apps/mcp/repo-texts/for-agents.ts#L19), [repo-texts/look.ts:245](../apps/mcp/repo-texts/look.ts#L245), [repo-texts/home.ts:84](../apps/mcp/repo-texts/home.ts#L84), [repo-texts/save.ts:109](../apps/mcp/repo-texts/save.ts#L109), [decisions/carry-out.ts:197](../apps/mcp/decisions/carry-out.ts#L197) | GitHub Reads repos, trees, blobs, heads and proposal status. Writes save or propose a spec under the existing Specs authorization. Other decision retries use the specific effect of the saved answer. Tool approvals still run for the requesting agent. |
| Daily renewal, background notifications and expiry jobs. [connect/renew.ts:10](../apps/mcp/connect/renew.ts#L10), [notify/notify.ts:124](../apps/mcp/notify/notify.ts#L124), [jobs.ts:26](../apps/mcp/jobs.ts#L26) | Renew a due password connection, send a saved event to subscribed owner devices, and expire due app records. Each operation owns its inputs and scope. |

Connection setup, status probes and CLI release delivery are request or deploy plumbing. The release lookup is fixed to the app’s own repo. [calls/check-connector.ts:11](../apps/mcp/calls/check-connector.ts#L11), [home-box/setup/run.ts:100](../apps/mcp/home-box/setup/run.ts#L100), [connect/check-apps.ts:36](../apps/mcp/connect/check-apps.ts#L36), [connect/cli-release.ts:8](../apps/mcp/connect/cli-release.ts#L8)

## Identity, pause and Activity

Define the **Agent Tools** identity and fixed permissions in `apps/mcp/db/platform-agent.ts` as release data in code. Each resolved caller has the owner’s scope and explicit per-operation Allow entries from the inventory. An absent entry means Off. Use the existing permissions resolver, `mayCall` and logged dispatcher. Bind each operation to its implementation and verified job, run or saved decision. Only those server entry points can resolve this identity, before loading connector credentials. It has no sign-in or editable agent row. Keep workflow checks for approved text, repo, commit and run ownership. On Agents, list its grants with “You can’t change these permissions here.”

Upgrades and rollbacks load the grants from their deployed version. Keep ordinary settings and old Activity readable with an additive platform marker, a compatible caller constraint and an empty `via` on platform rows. A rollback to the old app restores its old queue path and removes access to the new tools. It can still read the activity table.

**Pause all agents** holds autonomous queue work, including starts, messages, merges, reruns and reverts. Check the saved pause in the shared gate at dispatch, immediately before outbound effects. A held operation stays retryable and in-flight calls can finish. Preserve saved answers and let the owner explicitly stop a worker through the gate while paused. Resume picks up the same work. Sign-in maintenance and owner notices can continue while paused.

Show **Agent Tools** in Activity. Keep every outcome under the usual retention, with inputs and errors scrubbed. Collapse successful polling reads by job and time window before the feed limit, with a count and drill-down. Show changes, failures and unfinished writes individually.

## T3 Code’s tools

Feed the shared generator a pinned external MCP `tools/list` fixture from the upstream registry or a supplied capture. The research counted 67 external tools. Include every tool on the supported external list except `request_secret`, which is excluded at generation and dispatch. Bind each wrapper to one upstream name and validate its schema. Reuse API-tool confirmation, approvals and secret filtering. Each tool starts Off for existing and new agents and presets. New or changed tools stay Off under enabled groups. Ask waits for Mike, and Allow runs with the usual confirmation for Writes. [Connector research on `connector-coverage`](https://github.com/uptonm/agent-tools/blob/connector-coverage/docs/research/connectors/t3-code.md)

| Column | Examples and careful words |
| --- | --- |
| Reads | Verify observational calls against upstream behavior, including list, read, search and wait for threads and lookups of projects, models, machines, builds and issues. No careful words. |
| Writes | Launch, send or schedule work **Uses your subscription**. Interrupt or cancel **Stops work**. Merge or rerun checks **May go live**. `t3_pending_request` **Answers for you**. Machine links and `t3_mcp_server_update` **Changes who gets in**. Delete **Deletes**. Mixed calls such as `t3_queue` and uncertain calls count as Writes. Other writes use the group’s words or **Not checked by hand**. |

Show this on the T3 Code row. **T3 Code has one sign-in. Allowing this agent to start a worker lets it do whatever that worker can do.**

## Pull requests, in order

1. **Platform identity and non-T3 work.** Land after `next-sign-ins` (`e1ee998`) and the access groundwork in `api-tools-ground` (`1099487`). Both change `db/agents.ts`, `may-call.ts`, `call-tool.ts`, CLI/MCP discovery and the migration journal. Both claim migration 0025. Generate ours after their final order. Keep named CLI and Unnamed access from sign-ins and the Off and version rules from ground. Route machine preflight and the worker report/add-task caller check through shared policy. Per-run sign-ins still need to bind reports to their own run when they ship. **Done when** fakes prove scoped grants, isolation, pause/resume, Activity attribution and mixed-version reads.
2. **T3 connector and queue cutover.** After 1 and the shared generator and Agents/Approvals controls in [the API tools build](all-api-tools.md#the-pull-requests). The ground commit provides `fromApi` and `startsOff` metadata, settings and initial Agents controls. **Done when** fake MCP proves Off/Ask/Allow, reset on updates, the password tool excluded, and all eight queue calls using the same gate. Remove the `onlyFor` field, copy and tests, and rename the preset helper. Update the identities, Tasks and Starting work specs with the code.
