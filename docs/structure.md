# Structure of the six next parts

For Claude and the threads that build them. What each part does is in [its spec](specs/), and that isn't repeated here. This page says which modules there are, what they share, and in which order it's built. Nothing here starts before `collected` is live.

**In short:** 7 shared modules, 9 for the parts, 2 new adapters. Five go-lives, all in January. With 16 GB, four threads build at once, with 8 GB two.

## Rules

1. **A module has one job, and it's named after that job.** "Specs" or "Memory" isn't a module but a page, put together from several.
2. **Imports only go down:** `packages/internal` ← `packages/<service>` ← `apps/mcp/db/<module>` ← shared modules ← modules of the parts ← pages, tools and routes.
3. **Sideways only as the tables below say.** They become one file, `apps/mcp/may-import.json`, and a test fails at any other import.
4. **Each table in the database has one file that reads and writes it.**
5. **One adapter for each outside service.** Tasks uses `packages/linear`, Specs uses `packages/github`. Neither gets a second client.
6. **Three lists join it all, as the catalog does for connectors:** `groups.ts` (what has a level, with its tools), `decision-kinds.ts` (what a yes and a no do), `jobs.ts` (what runs on the clock). So a shared module never knows who uses it.

## Modules

All in `apps/mcp`, except where it says `packages`.

### Shared, built once and first

| Module | Its one job | Used by | May import |
| --- | --- | --- | --- |
| `clock` | Runs each job that's due, once, every 15 minutes | Schedules, triggers, claims, files, notes, today's daily clean-up | nothing |
| `notify` | Sends one notification to Mike's devices, and knows whether he has looked since | Approvals, decisions | nothing |
| `texts` | Splits a text at its headings, shows it safely, marks the words that changed | Specs, skills, rules, artifacts | nothing |
| `decisions` | Holds what waits for Mike and isn't a tool call, and takes his answer once | Gates, suggestions, questions, tasks that failed twice, stopped conversations | `notify` |
| `inbox` | Puts everything that waits for Mike in one order, and counts it | Approvals page, the number in the navigation | `approvals`, `decisions` |
| `suggestions` | Holds a suggested change to a text, and knows whether it still fits | Specs, skills, rules | `decisions`, `texts` |
| `wake` | Starts an agent, writes to it or stops it, and counts what Mike didn't press | Starting work, Messages | `packages/t3-code`, `home-box` |

### For the parts

| Module | Its one job | Page | May import |
| --- | --- | --- | --- |
| `repo-texts` | Copies the Markdown files of a repo's folder, and saves an approved one as a commit | Specs, Skills | `packages/github`, `suggestions`, `texts` |
| `work` | Knows who holds a Linear task, what it needs, its tries and what it made | Tasks | `packages/linear`, `decisions` |
| `schedules` | Turns a time or an event into one open task | Tasks, second tab | `work`, the adapters it looks with |
| `starts` | Picks who does a task, and starts them | Tasks | `work`, `wake` |
| `talks` | Keeps what agents write about a task, and stops after 10 messages without progress | Messages | `work`, `wake`, `decisions` |
| `rules` | Keeps Mike's rules, and hands them to agents | Memory | `suggestions` |
| `notes` | Keeps facts: who may read one, and when it ends | Memory | nothing |
| `files` | Keeps files by version, within our limits | Artifacts | `packages/file-store` |
| `sign-ins` | Says which sign-in on a machine is which agent, and what kind of machine it is | Machines, Agents | nothing |

New adapters: `packages/t3-code`, and `packages/file-store` once it's settled where files are kept.

### What changes in what we have

- **Levels.** A connector becomes one kind of "group", and Tasks, Memory, Specs and Artifacts are the other. Both have a name, tools and a level. So the lines, presets, Approvals for a tool call, Activity, MCP and the CLI work for them without new code. The CLI gets their tools from the site, so it needs no release for them.
- **The phone's bar** becomes Approvals, Tasks, Agents, Activity and More, as the six designs agreed. Connectors moves under More in go-live 2, together with Tasks.
- **A file over 3 MB can't go through a tool call.** So `files` hands the agent an address where it may add that one file, straight in the storage.
- **A note about a person needs nothing new either.** It's a tool that always asks, with today's 24 hours.
- **`may-call.ts` stays the only place that decides.** It gets one more input: the levels of the agents whose messages the caller has read for its task.
- **`auth/caller.ts` stays the only place that says who is calling.** It learns the sign-ins of agents on machines.
- **The loose files in `apps/mcp` go into two folders,** `calls` and `server`, and `schema.ts` becomes one file for each module. Nothing else changes in that step. It comes first, because it touches what everybody touches.
- **One way to plan a change, in `packages/internal/plan.ts`.** Four threads each wrote their own this week, for Cloudflare, UniFi, Vercel with GitHub, and the rest. They become one in that same step.

## A decision isn't an approval

`approvals` stays as it is, with its own table, because it makes sure that a call runs at most once. A decision has other rules:

| | Approval | Decision |
| --- | --- | --- |
| What it holds | One tool call | A gate, a suggestion, a question, or a task or conversation that got stuck |
| Clock | 24 hours | None, or a time with what happens then |
| Mike's answer | Yes or no | Yes, no with a sentence, or one of a few answers |
| After a yes | Runs once. If the end is unknown, it's never repeated | Saved first, then carried out, and repeated until it worked |

So every kind of decision has to notice that it's done already. For a spec, that's the file having the new text.

**No tool can answer a decision,** over MCP or the CLI. Only the page can, with Mike's own sign-in.

## Migrations

All of them only add. One for each go-live, made by the lead after the branches are together, so two threads never make the same number.

| Number | Adds | After a rollback |
| --- | --- | --- |
| 0014 to 0017 | Home Connection's sign-in, presets, the pause, Google's question. Come with `collected` | As told with each |
| 0018 | `decisions`, `suggestions`, `devices`, `jobs` | What waits stays saved. Nobody can answer it until we're back |
| 0019 | `repo_texts`, `tasks`, `tries`, `made` | The tasks are in Linear and the specs in their repos, so nothing is lost |
| 0020 | `agent_sign_ins`, and the kind of a machine | An agent with such a sign-in is signed out. It never becomes Mike |
| 0021 | `talks`, `messages`, `message_reads`, `rules`, `notes`, `files`, `file_versions` | Agents get no rules and no notes. Files stay stored |
| 0022 | `schedules`, `starts`, `who_does_what` | Nothing starts by itself |

New levels need no migration: they have a name of their own in the table we have, and an older version treats one it doesn't know as Off.

**One thing a rollback of 0020 does undo:** on a Guarded machine, a call without a name counts as Mike again, as it does today. Starting work comes later, so nothing starts by itself in such a version.

## Order

| Go-live | What | Who builds, at the same time |
| --- | --- | --- |
| 1. Shared | First the folders and lists, by the lead alone. Then the shared modules | Messages: `notify`, `decisions`, `inbox`. Specs and Artifacts: `texts`, `suggestions`. Tasks: groups, `clock` |
| 2. Specs and Tasks | `repo-texts` with its page, `work` with its page | Specs and Artifacts. Tasks |
| 3. Identities for the CLI | `sign-ins`, by itself, so a rollback takes nothing else along | Identities, at the same time as 2 |
| 4. Messages, Memory, Artifacts | `talks`, `rules`, `notes`, `files`. Skills | One thread each |
| 5. Starting work | `starts`, `schedules`, and Claude on Boris last | Starting work |

- **What Mike notices first is go-live 1:** notifications on his phone for the approvals he has today.
- **`wake` is built next to 2 and 3,** by the thread for Starting work, and goes live with 4.
- **`wake` itself refuses to start what Mike didn't press** on a machine where the CLI still counts as him. That's one check in one place, for Messages and Starting work alike.
- **Home Connection's narrow sign-in,** the first step in the spec for the CLI, is in `collected` already.

## How many can work at once

Measured today in this container, which has 8 GB. T3 Code, all sleeping threads and `/tmp` take about 3.3 GB. A type check takes 0.6 GB for a second. A heavy run may take 1.5 GB. A builder who runs the site with a database and a browser needs about 1.5 GB. That last number is an estimate.

| | 16 GB | 8 GB |
| --- | --- | --- |
| Builders at once | 4 | 2 |
| Heavy runs at once | 2 | 1 |
| Next to them | The lead and one reviewer | The lead and one reviewer |
| Go-lives 1 and 4 | All at once | Two threads at a time |
| Looking at the site in a browser | Everybody | One at a time, under the lock |

With 8 GB, the order and the go-lives stay the same. Only the waiting gets longer.

## Going live

- **Nothing of this in December.** 289 Actions minutes are left. `collected` takes about 40, and the rest stays for a fix. On January 1, it's 2,000 again.
- **A go-live costs about 40 minutes:** one pull request and one deploy. Five are 200, and with one fix each 400.
- **Until then, everything goes to a branch `next`.** Pushing there costs nothing, because the checks only run on a pull request and on `main`. The full tests run here, under the lock.
- **Each part gets a review by a fresh Claude Fable 5.2** before it goes into `next`.
- **Claude also reads these, because they decide who may do what:** `decisions`, groups and `may-call.ts`, `sign-ins`, `wake`, who gets which note, and the closed box for pages in Artifacts.

## To find out before anyone builds on it

1. **Which plan Neon is on.** Looking every 15 minutes keeps the database awake for a third of the time. That's about 60 of the 100 compute hours that the free plan has each month, before anybody uses the site. When they run out, the site stops. On the free plan, I'd look only while a schedule, a trigger or a claim needs it.
2. **That Vercel is on Pro,** as the spec says. On the free plan, a job may run once a day, and a deploy with more fails.
3. **Starting a thread in T3 Code from outside.** Nobody has tried it. One try with a real sign-in, before `packages/t3-code` is written.
4. **Mike's one line in Claude, ChatGPT and Muse.** It needs no code, so it can be tried now. If they don't follow it, Memory changes.
5. **Where files are kept: R2 or Vercel Blob.** Only `packages/file-store` waits for it.
