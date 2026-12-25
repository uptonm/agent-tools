# Agent Tools as an agent

Approved plan. The inventory is from `api-tools` at `d8ba710`.

## What runs outside the tool gate today

| Where | Fixed right needed |
| --- | --- |
| Worker starts, polls, messages, stops and model lookups, including Tasks controls and saved answers. [workers/index.ts:7](../apps/mcp/workers/index.ts#L7), [queue/look.ts:91](../apps/mcp/queue/look.ts#L91), [queue/overview.ts:218](../apps/mcp/queue/overview.ts#L218), [queue/kinds.ts:255](../apps/mcp/queue/kinds.ts#L255), [queue/merge.ts:110](../apps/mcp/queue/merge.ts#L110) | T3 Reads `orchestrator_capabilities`, `t3_environment_read`, `t3_project_list`, `t3_thread_list`, `t3_thread_read`. T3 Writes `t3_thread_launch`, `t3_thread_send`, `t3_thread_interrupt`. |
| Queue ticks, daily reconciliation, Tasks views, plan approvals and worker follow-ups. [queue/linear.ts:20](../apps/mcp/queue/linear.ts#L20), [queue/look.ts:452](../apps/mcp/queue/look.ts#L452), [queue/runs.ts:95](../apps/mcp/queue/runs.ts#L95), [queue/report.ts:165](../apps/mcp/queue/report.ts#L165) | Linear Reads open and selected projects and their issues. Writes create a follow-up issue and move a task between unstarted, started and completed. |
| Report validation and the queue’s reader, merge and main-branch checks. [queue/github.ts:43](../apps/mcp/queue/github.ts#L43), [queue/report.ts:120](../apps/mcp/queue/report.ts#L120), [queue/merge.ts:251](../apps/mcp/queue/merge.ts#L251), [queue/merge.ts:433](../apps/mcp/queue/merge.ts#L433) | GitHub Reads PRs, workflows, checks and changed paths. Writes rerun failed checks, merge the checked head and revert the queue’s own merge. Keep repo-scoped GitHub permissions. |
| Daily Specs scan, refresh before worker start and on-demand reads, plus retries of saved Specs decisions. [repo-texts/daily.ts:13](../apps/mcp/repo-texts/daily.ts#L13), [repo-texts/for-agents.ts:19](../apps/mcp/repo-texts/for-agents.ts#L19), [repo-texts/look.ts:245](../apps/mcp/repo-texts/look.ts#L245), [repo-texts/home.ts:84](../apps/mcp/repo-texts/home.ts#L84), [repo-texts/save.ts:109](../apps/mcp/repo-texts/save.ts#L109), [decisions/carry-out.ts:197](../apps/mcp/decisions/carry-out.ts#L197) | GitHub Reads repos, trees, blobs, heads and proposal status. Writes save or propose a spec under the existing Specs authorization. Other decision retries use the specific effect of the saved answer. Tool approvals still run for the requesting agent. |

Fixed rights cover calls to connected services in the owner’s name. Expiring rows, renewing a sign-in and sending owner notices are app housekeeping. Connection setup, status probes and CLI release delivery are request or deploy plumbing. The release lookup is fixed to the app’s own repo. [calls/check-connector.ts:11](../apps/mcp/calls/check-connector.ts#L11), [home-box/setup/run.ts:100](../apps/mcp/home-box/setup/run.ts#L100), [connect/check-apps.ts:36](../apps/mcp/connect/check-apps.ts#L36), [connect/cli-release.ts:8](../apps/mcp/connect/cli-release.ts#L8)

## Identity, pause and Activity

Define the **Agent Tools** identity and fixed permissions in `apps/mcp/db/platform-agent.ts` as release data in code. Each resolved caller has the owner’s scope and explicit per-operation Allow entries from the inventory. An absent entry means Off. Use the existing permissions resolver, `mayCall` and logged dispatcher. Bind each operation to its implementation and verified job, run or saved decision. Only those server entry points can resolve this identity, before loading connector credentials. It has no sign-in or editable agent row. Keep workflow checks for approved text, repo, commit and run ownership. On Agents, list its grants with “You can’t change these permissions here.”

Upgrades and rollbacks load the grants from their deployed version. Keep ordinary settings and old Activity readable with an additive platform marker, a compatible caller constraint and an empty `via` on platform rows. A rollback to the old app restores its old queue path and removes access to the new tools. It can still read the activity table.

**Pause all agents** holds autonomous queue work, including starts, messages, merges, reruns and reverts. Check the saved pause in the shared gate at dispatch, immediately before outbound effects. A held operation stays retryable and in-flight calls can finish. Preserve saved answers and let the owner explicitly stop a worker through the gate while paused. Resume picks up the same work. Sign-in maintenance and owner notices can continue while paused.

Show **Agent Tools** in Activity. Log each change, failure and unfinished call with the usual retention and scrub its inputs and errors. A successful clock Read increments a stored count for that day and service. Activity shows that count as one line.

## T3 Code’s tools

Generate 66 tools from the external MCP registry at one commit in T3 Code’s public source. Exclude `request_secret` at generation and dispatch. Check every effect against its implementation. Bind each wrapper to one upstream name and validate its schema. Reuse API-tool confirmation, approvals and secret filtering. Each tool starts Off for existing and new agents and presets. New or changed tools stay Off under enabled groups. Ask waits for Mike, and Allow runs with the usual confirmation for Writes. [Connector research on `connector-coverage`](https://github.com/uptonm/agent-tools/blob/connector-coverage/docs/research/connectors/t3-code.md)

The pinned release yields 67 because its external registry already hides `request_secret`. The source inventory keeps all 67 for review while the published count is decided. [Catalog review](../packages/t3-code/api/README.md)

| Column | Examples and careful words |
| --- | --- |
| Reads | Verify observational calls against upstream behavior, including list, read, search and wait for threads and lookups of projects, models, machines, builds and issues. No careful words. |
| Writes | Launch, send or schedule work **Uses your subscription**. Interrupt or cancel **Stops work**. Merge or rerun checks **May go live**. `t3_pending_request` **Answers for you**. Machine links and `t3_mcp_server_update` **Changes who gets in**. Delete **Deletes**. Mixed calls such as `t3_queue` and uncertain calls count as Writes. Other writes use the group’s words or **Not checked by hand**. |

Show this on the T3 Code row. **T3 Code has one sign-in. Allowing this agent to start a worker lets it do whatever that worker can do.**

## Pull requests, in order

1. **A · T3 Code for agents.** Base `platform-agent` on `origin/api-tools-ground` once its shared generator lands. Keep the queue’s current path. **Done when** all 66 tools are generated, fake MCP proves Off/Ask/Allow and reset on updates, `request_secret` cannot dispatch, and `onlyFor` and its copy are gone. Update the specs and `docs/setup.md`. Record which test fails when each security check is deliberately broken.
2. **B · Platform identity and queue.** After A and `next-sign-ins`, whose CLI identities overlap ground in `db/agents.ts`, `may-call.ts`, `call-tool.ts`, discovery and migration 0025. **Done when** all queue calls to T3 Code, Linear and GitHub use the shared gate and fakes prove scoped grants, isolation, pause/resume, Activity attribution and mixed-version reads.
3. **C · Specs and remaining connected-service calls.** After B. **Done when** daily and on-demand Specs work and saved-decision retries use narrowly scoped grants. Verify owner approval, original caller attribution for tool approvals and the daily Activity counts.
