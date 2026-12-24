# What was looked up

All of it on December 24, 2026, in public docs. Nothing was tried on a real account.

## Which agents can be started today

| Agent | From outside? | How | Source |
| --- | --- | --- | --- |
| **T3 Code** | Yes | An app signs in to T3 Code's MCP server and starts a thread, with project, model and its own copy of the repo. It can also read the thread and stop it. Needs T3 Connect, and the machine has to be on | [Outside agents](https://github.com/pingdotgg/t3code/blob/main/docs/user/outside-agents.md) |
| | Yes | A webhook starts a thread, with one fixed prompt per address. T3 Code can keep it for 24 hours while the machine is off | [Scheduled tasks and webhooks](https://github.com/pingdotgg/t3code/blob/main/docs/user/project-settings.md#scheduled-tasks-and-webhooks) |
| | No | A prompt link only opens a draft. Nothing is sent until you press Send | [Prompt links](https://github.com/pingdotgg/t3code/blob/main/docs/user/prompt-links.md) |
| **Claude Code, on a machine** | Yes | `claude -p`, with a sign-in that lasts a year from `claude setup-token` | [Headless](https://code.claude.com/docs/en/headless), [Sign-in](https://code.claude.com/docs/en/authentication#generate-a-long-lived-token) |
| **Claude Code, in the cloud** | Yes | Each saved task has an address and a key. At most 30 starts an hour. The answer is a link to the session, and nothing more. The docs call it experimental | [Trigger a routine](https://platform.claude.com/docs/en/api/claude-code/routines-fire) |
| **Codex, on a machine** | Yes | `codex exec`, or as a model in T3 Code | [Non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode) |
| **Codex, in the cloud** | Through Linear | Assign an issue to Codex, or mention it in a comment. Paid plans only | [Codex in Linear](https://learn.chatgpt.com/docs/third-party/linear) |
| **Muse**, the assistant | No | It has its own timer, and can ask Agent Tools for work each time | [Agent Relay's guide](https://agentrelay.com/blog/connect-muse-to-agent-relay): "Muse doesn't have an incoming webhook we can call" |
| **Muse Code** | Yes | A different product: a coding agent for the terminal. T3 Code can run it | [Muse Code](https://dev.meta.ai/docs/muse-code), [in T3 Code](https://github.com/pingdotgg/t3code/blob/main/docs/user/providers-muse.md) |

**Why the MCP server and not the webhook for T3 Code:** the webhook's model and prompt are fixed, so three models and a dozen repos would need 36 of them. The price is a new sign-in every 30 days. T3 Code's source has no way to renew it without you.

**T3 Code has schedules and webhooks of its own.** They work today, for T3 Code alone. They make no task, have no daily limit, and Muse and Claude on Boris can't use them.

## Vercel's free plan

- The new **Schedules** (beta) run every 15 minutes at most, and up to 15 minutes late. 5,000 runs a month are free. A look every 15 minutes needs about 3,000. [Limits](https://vercel.com/docs/schedules/limits)
- The older **cron jobs** run once a day at most, somewhere within the hour. Agent Tools uses one of these today, for cleaning up. [Usage](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)
- **Webhooks** for a failed deploy need a paid plan. [Webhooks](https://vercel.com/docs/webhooks)

## The database

Each look wakes Neon, and it stays awake for five minutes after. By my estimate that's about 65 of the 100 free compute hours a month, before anything else. It fits, but it's the tightest free limit here. A look every 30 minutes would halve it. [Plans](https://neon.com/docs/introduction/plans)

## The five triggers

Each one can be found with a tool that Agent Tools has already, and that only looks: `vercel_list_deployments`, `github_list_runs`, `uptime-kuma_list_monitors`, `beszel_list_alerts` and `uptime-kuma_list_certificates`. The last one needs a sign-in at Uptime Kuma, not only the public status page.

## What I couldn't confirm

- **Muse:** Meta has no public page that says it can't be started from outside. Two reports by others say so, and I found nothing against it. I also don't know if each look uses up credits.
- **T3 Code:** whether an outside app can see how many credits are left. The docs only have a command on the machine itself. So the picture "Out of credits, back at 3:00 PM" assumes that a stopped run says so.
- **T3 Code:** whether stopping a thread from outside also stops the helpers inside it. The docs say so for the Stop button.
- **Codex in the cloud:** any address or command that starts a task directly. Older versions had one, and today's docs don't mention it.
- **Vercel Schedules** are in beta, and the docs say the limits may change.
- **Claude's plan:** whether runs through `claude -p` count exactly like a chat. The docs I read don't say.
