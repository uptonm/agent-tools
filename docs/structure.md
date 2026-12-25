# Structure of the six next parts

For Claude and the threads that build them. What each part does is in [its spec](specs/), and that isn't repeated here. This page says which modules there are, what they share, and in which order it's built. Where the editor's README has another order, this page counts. The lead changes this page when something turns out differently.

**In short:** 7 shared modules, 9 for the parts, 2 new adapters, and one command for pull requests that comes before all of it. Five go-lives, in January, and Start with a press between them. Three threads build at once, next to the adapter for T3 Code, which is light work.

## Rules

1. **A module has one job, and it's named after that job.** "Specs" or "Memory" isn't a module but a page, put together from several.
2. **Imports only go down:** `packages/internal` ← `packages/<service>` ← `apps/mcp/db/<module>` ← shared modules ← modules of the parts ← pages, tools and routes. `db/agents.ts` and `db/presets.ts` still use `access`, from before this page. Nothing new does.
3. **Sideways only as the tables below say.** They're written down in `apps/mcp/may-import.json`, and a test fails at any other import. Whoever adds a module adds its line. `db` in there doesn't include `db/decisions`: only `decisions` and `jobs` have it, by its own name, because whoever does can save an answer that only Mike may give.
4. **Each new table in the database has one file that reads and writes it.** Some that we have are read in two.
5. **One adapter for each outside service.** Tasks uses `packages/linear`, Specs uses `packages/github`. Neither gets a second client.
6. **Three lists join it all, as the catalog does for connectors:** `toolboxes.ts` (what has Reads and Writes, with its tools), `decision-kinds.ts` (what a yes and a no do, and comes with `decisions`), `jobs.ts` (what runs by itself). So a shared module never knows who uses it.

## Modules

All in `apps/mcp`, except where it says `packages`.

### Shared, built once and first

| Module        | Its one job                                                                     | Used by                                                                       | May import                     |
| ------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------ |
| `clock`       | Looks every 15 minutes, and runs each job that's due, once                      | Schedules, triggers, claims, files, notes, today's daily clean-up             | nothing                        |
| `notify`      | Sends one notification to Mike's devices, and knows whether he has looked since | Approvals, decisions                                                          | nothing                        |
| `texts`       | Splits a text at its headings, shows it safely, marks the words that changed    | Specs, skills, rules, artifacts                                               | nothing                        |
| `decisions`   | Holds what waits for Mike and isn't a tool call, and takes his answer once      | Gates, suggestions, questions, tasks that failed twice, stopped conversations | `notify`, `clock`              |
| `inbox`       | Puts everything that waits for Mike in one order, and counts it                 | Approvals page, the number in the navigation                                  | `approvals`, `decisions`       |
| `suggestions` | Holds a suggested change to a text, and knows whether it still fits             | Specs, skills, rules                                                          | `decisions`, `texts`           |
| `wake`        | Starts an agent, writes to it or stops it. As many at once as Mike set, the rest in line | Starting work, Messages                                                       | `packages/t3-code`, `home-box` |

### For the parts

| Module       | Its one job                                                                         | Page              | May import                                                                                    |
| ------------ | ----------------------------------------------------------------------------------- | ----------------- | --------------------------------------------------------------------------------------------- |
| `repo-texts` | Copies the Markdown files of a repo's folder, and saves an approved one as a commit | Specs, Skills     | `packages/github`, `suggestions`, `texts`                                                     |
| `work`       | Knows who holds a Linear task, what it needs, its tries and what it made            | Tasks             | `packages/linear`, `decisions`, `clock`, and from `approvals` whether an agent waits for Mike |
| `schedules`  | Turns a time or an event into one open task                                         | Tasks, second tab | `work`, the adapters it looks with                                                            |
| `starts`     | Picks who does a task, and starts them                                              | Tasks             | `work`, `wake`                                                                                |
| `talks`      | Keeps what agents write about a task, and stops after 10 messages without progress  | Messages          | `work`, `wake`, `decisions`                                                                   |
| `rules`      | Keeps Mike's rules, and hands them to agents                                        | Memory            | `suggestions`                                                                                 |
| `notes`      | Keeps facts: who may read one, and when it ends                                     | Memory            | nothing                                                                                       |
| `files`      | Keeps files by version, within our limits                                           | Artifacts         | `packages/file-store`                                                                         |
| `sign-ins`   | Says which sign-in on a machine is which agent, and what kind of machine it is      | Machines, Agents  | nothing                                                                                       |

New adapters: `packages/t3-code`, and `packages/file-store` for Vercel Blob.

### For building, not part of the site

| Module               | Its one job                                                                                 | Used by                                         |
| -------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Pull request command | Fills in `.github/pull_request_template.md`: links, pictures and coverage, before and after | Every pull request                              |
| Its picture script   | Takes a page with invented data, on a desktop and on a phone                                | That command, and everybody who looks at a page |
| Its coverage         | Says how much of the changed code is tested                                                 | That command                                    |

One thread builds these first, on the branch `pull-request-proof`, because every builder uses them. Whoever adds a page adds it to the picture script in the same pull request. No part gets a picture script of its own. `CONTRIBUTING.md` will say how it's done.

### What changes in what we have

- **`calls` asks one file of `work` around every call of a connector's tool:** `work/watch.ts`. An agent with Linear's Writes can write a task's words with Linear's own tools, and Linear shows that as Mike's doing. Every such call runs through `calls/run-tool.ts`, so that's the one place where Tasks can get to know it. `calls` imports nothing else of `work`.
- **Permissions.** A connector is one kind of toolbox, and Tasks, Memory, Specs and Artifacts are the other. Both have a name and tools, and each tool is under Reads or Writes. So the rows, presets, Approvals for a tool call, Activity, MCP and the CLI work for them without new code. The CLI gets their tools from the site, so it needs no release for them.
- **The phone's bar** becomes Approvals, Tasks, Agents, Activity and More, as the six designs agreed. Connectors moves under More in go-live 2, together with Tasks.
- **A file over 3 MB can't go through a tool call.** So `files` hands the agent an address where it may add that one file, straight in Vercel Blob. The limits are ours, because Vercel only warns: 50 MB for one file, 200 MB and 1,000 files a day, and 3 GB for what Mike keeps. `files` counts before it gives out an address, and that address takes no more than the size it was asked for.
- **A note about a person needs nothing new either.** It's a tool of its own that starts on Ask, with today's 24 hours.
- **`may-call.ts` stays the only place that decides.** It gets one more input: the settings of the agents whose messages the caller has read for its task.
- **`auth/caller.ts` stays the only place that says who is calling.** It learns the sign-ins of agents on machines.
- **The loose files in `apps/mcp` are in three folders now,** `access`, `calls` and `server`, and `schema.ts` is one file for each module. That came first, because it touches what everybody touches.
- **One way to plan a change, in `packages/internal/plan.ts`.** Four threads each wrote their own, for Cloudflare, UniFi, Vercel with GitHub, and the rest. They became one in that same step. Uptime Kuma keeps its own, because its plan needs an open socket.

- **`clock` may be used by every module that has something with a time.** It never knows who they are: they're in `jobs.ts`.

## A decision isn't an approval

`approvals` stays as it is, with its own table, because it makes sure that a call runs at most once. A decision has other rules:

|               | Approval                                              | Decision                                                                   |
| ------------- | ----------------------------------------------------- | -------------------------------------------------------------------------- |
| What it holds | One tool call                                         | A gate, a suggestion, a question, or a task or conversation that got stuck |
| Clock         | 24 hours                                              | None, or a time with what happens then                                     |
| Mike's answer | Yes or no                                             | Yes, no with a sentence, or one of a few answers                           |
| After a yes   | Runs once. If the end is unknown, it's never repeated | Saved first, then carried out. Repeated until it worked, but not forever   |

- **Every kind of decision has to notice that it's done already.** For a spec, that's the file having the new text. Otherwise repeating it isn't safe.
- **It's tried five times:** at once, then after 15 minutes, 1 hour, 4 hours and 12 hours. After that it's back in Approvals, says what's wrong in the service's own words, and offers **Try again** and **Drop it**. When it's about something else by now, **Try again** is only there if the answer still counts. The same goes for one with nothing left to decide, once its kind has said that trying again can't help.
- **It comes back at once when trying again can't help,** such as when the file is gone or the text no longer fits. A service that says it isn't allowed is no such case, because Mike can put that right.
- **Until it worked, it doesn't look done.** The page says "Not finished yet" and when it's tried next. When a kind just has to wait, such as while others are changing the text, it says why in our own words.
- **An answer counts for what Mike saw, and for nothing else.** When something has changed since he opened the page, he has to look again. One case is different: an agent that keeps changing its own suggestion doesn't stop him from answering another agent's. Each kind of decision says when that's so, and compares once more before it changes anything.
- **Approvals shows everything in one order:** what agents want to do, gates, suggestions, questions, conversations that stopped, and tasks that failed twice.

**No tool can answer a decision,** over MCP or the CLI. Only the page can, with Mike's own sign-in.

## The clock and the database

The plan is made as if Neon is on the free plan. That has 100 compute hours a month, and when they're gone, the site stops until the next month. The smallest database uses a quarter of one for each hour that it's awake, and it stays awake for 5 minutes after the last question. Nobody can change those 5 minutes on that plan. Checked on December 24, 2026.

**So a look must not ask the database whether something is due.** A look every 15 minutes that does costs 61 of the 100 hours.

- **`clock` keeps the time of the next job outside the database,** in Vercel's Runtime Cache. Whoever saves a schedule, a claim or an end date tells `clock`, and it notes the earliest one. A look reads that time, and ends there if it hasn't come.
- **The note may be missing or wrong, and nothing gets lost.** It counts for 6 hours at most, and then `clock` asks the database and writes a new one. Without a note, only a look in the first 2 minutes of an hour asks. From Vercel that's one, so a cache that keeps nothing costs 24 wake-ups a day. Somebody else who calls all the time can then keep the database awake for 7 minutes of each hour, because nothing can count without a note. A job can be late by 6 hours, and never forgotten.
- **Triggers look without the database too.** For GitHub and Vercel, the key belongs to the site and isn't in the database: they only need the ID of the installation, which is no secret. Uptime Kuma and Beszel need a saved password. `clock` keeps those next to the note, encrypted as in the database, for 6 hours at most. Disconnect removes them first, and says so if that fails. The database only wakes up when something changed since the last look.
- **Nothing that Mike asked for is ever held back by a number of ours.** That's a schedule, a trigger, a start that waits for a free slot, the end of a run that frees one, a task that's taken back, and a yes of his that still has to be carried out. A look runs them whenever they're due, however often the database woke up that day. After one failed, it waits an hour or longer before it tries again, as today.
- **Only our own work has a limit:** 40 wake-ups a day for the clean-up and for a note that's missing or too old. They have a count of their own, so neither can use up what the other needs. When it's reached, our work waits for a look that something else brings, or for midnight UTC. A job is Mike's unless it says that it's ours, so forgetting to say it holds nothing back.
- **Today it's one count for everything,** and at 40 nothing runs by itself until midnight. That's fine for go-live 1, which has nothing of his that repeats. It has to be changed before Start goes live, because starts already wait in line there, and not only before schedules do.
- **Anybody can call the address, and it does nothing but what's due.** With a note, a look only wakes the database when something is due, and a job that has just run isn't due again for 15 minutes. So a stranger can only bring forward what would have run anyway. Vercel's new Schedules can call a private function without a key. They're in beta, so `clock` moves to them once they're out of it.
- **How a run goes is looked up without the database.** The last state of each open run is kept next to the note, and so is what's needed to ask T3 Code: its address, and its sign-in, encrypted as in the database, for 6 hours at most. The database only hears of it when the state has changed. Disconnect removes the sign-in there first, and says so if that fails.
- **When the month's hours get tight, the page for schedules says so early,** with about how many of the 100 are used and the day they'd run out at this pace. Nothing is skipped because of it. The number is worked out from the calls in Activity and the looks of `clock`, so it's an estimate. Neon knows the exact one, but asking it takes a key, and a new key waits for Mike.

|                                                | A day                                        | Compute hours a month |
| ---------------------------------------------- | -------------------------------------------- | --------------------- |
| Nothing is due                                 | 4 looks, because the note ends after 6 hours | 2.5                   |
| 10 schedules, and 5 times something happened   | 15 more                                      | 9                     |
| **Together, on a usual day**                   | 19                                           | **about 12**          |
| 5 more schedules, each 6 times a day           | 30 more                                      | 19                    |
| The worst that `clock` can do                  | 96, so every look wakes it                   | 61                    |
| Left for Mike and his agents, on the worst day | awake for 5 hours                            | 39                    |

Claims don't add to this. One only runs out while an agent works, and then the database is awake already.

**What this doesn't solve:** agents that call tools for more than 13 hours a day, every day, use up the free plan without any clock. When all 100 hours are gone, Neon stops the database until the next month, and with it the site. Neon's page shows how much is used, and I look there one week after go-live 2.

## Migrations

All of them only add. One for each go-live, made by the lead after the branches are together, so two threads never make the same number. From 0021 on, the number is whatever comes next on the day: Start may go live before the sign-ins, or with Tasks.

| Number       | Adds                                                                             | After a rollback                                                         |
| ------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| 0014 to 0017 | Home Connection's sign-in, presets, the pause, Google's question. Live           | As told with each                                                        |
| 0018         | What each agent may do with each tool: Reads, Writes, and the custom tools       | No agent may do more than before the update                              |
| 0019         | `decisions`, `suggestions`, `devices`, `jobs`                                    | What waits stays saved. Nobody can answer it until we're back            |
| 0020         | `repo_texts`, `tasks`, `tries`, `made`                                           | The tasks are in Linear and the specs in their repos, so nothing is lost |
| With Start   | `starts`, `who_does_what`                                                        | What runs in T3 Code goes on there. Nobody can start more                |
| Sign-ins     | `agent_sign_ins`, and the kind of a machine                                      | An agent with such a sign-in is signed out. It never becomes Mike        |
| Go-live 4    | `talks`, `messages`, `message_reads`, `rules`, `notes`, `files`, `file_versions` | Agents get no rules and no notes. Files stay stored                      |
| Go-live 5    | `schedules`                                                                      | Nothing starts by itself                                                 |

The settings of a new part need no migration: they have a name of their own in the tables we have, and an older version treats one it doesn't know as Off.

**A rollback of the sign-ins signs a Guarded machine out.** The version before doesn't know that its sign-in stopped being Mike, so that sign-in is marked as signed out as well. It never becomes Mike again.

## Order

| Go-live                        | What                                                                                                                                           | Who builds, at the same time                                                                                     |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1. Shared                      | First the folders and lists, by the lead alone. Then the shared modules                                                                        | Messages: `notify`, `decisions`, `inbox`. Specs and Artifacts: `texts`, `suggestions`. Tasks: toolboxes, `clock` |
| 2. Specs and Tasks             | `repo-texts` with its page, `work` with its page                                                                                               | Specs and Artifacts. Tasks                                                                                       |
| Start with a press             | `packages/t3-code`, the part of `wake` that starts one, and `starts` with its button on a task. With 2 if it's ready, otherwise right after it | Starting work                                                                                                    |
| 3. Identities for the CLI      | `sign-ins`, by itself, so a rollback takes nothing else along                                                                                  | Identities, at the same time as 2                                                                                |
| 4. Messages, Memory, Artifacts | `talks`, `rules`, `notes`, `files`. Skills                                                                                                     | One thread each                                                                                                  |
| 5. What starts by itself       | `schedules` with triggers, and Claude on Boris last                                                                                            | Starting work                                                                                                    |

- **What Mike notices first is go-live 1:** notifications on his phone for the approvals he has today.
- **Start comes earlier than planned.** Mike decided on December 24 that T3 Code does the work, started from here. The adapter is written now, on `next-t3-code`: first what only reads, against a fake. When memory gets tight, go-live 1, the fixes for Tasks and Specs, and the runners on Boris go first.
- **`wake` goes live in two parts,** both by the thread for Starting work: starting and stopping what Mike pressed with Start, and writing to an agent with 4.
- **A press on Start counts for the text that Mike saw,** like every yes. What T3 Code does there counts as him until the identities are live, so words that an agent wrote or changed since may never start with it. The new thread gets the text that he saw, and not a link to look it up.
- **What an agent added or changed can't be started before his yes** under "Suggested by agents".
- **`wake` itself refuses to start what Mike didn't press** on a machine where the CLI still counts as him. So whatever starts by itself waits for 3. That's one check in one place, for Messages and Starting work alike.
- **Home Connection's narrow sign-in,** the first step in the spec for the CLI, is live already.

## How many can work at once

This container has 12 GB since today. T3 Code, all sleeping threads and `/tmp` take about 3.3 GB. A type check takes 0.6 GB for a second. A heavy run may take 1.5 GB. A builder who runs the site with a database and a browser needs about 1.5 GB. That last number is an estimate.

- **Three builders at once,** next to the lead and one reviewer.
- **Two heavy runs at once,** the second only while 4 GB are free. One command gives out both places.
- **Looking at the site in a browser counts as a heavy run.**
- **Go-lives 1 and 4 have three threads each,** so nobody waits. A review starts when a builder is done.

## Going live

- **December has room for exactly one more pull request.** 247 Actions minutes were left on December 24, each pull request takes about 42, and 200 have to stay. On January 1 it's 2,000 again.
- **That one is for the permissions of each tool,** which Mike asked for on December 24, together with what's on `next` already: the folders, the button "Add to Claude" and the command for pull requests.
- **Go-live 1 waits for January 1.** Its modules are collected on the branch `go-live-1`, so `next` can go up at any time. If all of it is ready early, it may ride along. It holds nothing up.
- **A go-live costs about 40 minutes:** one pull request and one deploy. Five are 200, and with one fix each 400.
- **Until then, everything goes to `next` or `go-live-1`.** Pushing there costs nothing, because the checks only run on a pull request and on `main`. The full tests run here, under the lock.
- **Each pull request shows what it changes:** pictures and coverage before and after, and links to its spec and its Linear issues. All of that is made here on this machine, so it costs no minutes.
- **Each part gets a review by a fresh Claude Fable 5.2** before it's merged there.
- **Mike reads it all once it has landed.** A merge doesn't wait for a yes. These still do: what costs money or accepts terms, deleting something that isn't ours, DNS, new keys, and weakening a security check.
- **Claude also reads these, because they decide who may do what:** `decisions`, `toolboxes.ts` and `may-call.ts`, `sign-ins`, `wake`, who gets which note, and the closed box for pages in Artifacts.

## To find out before anyone builds on it

1. **That a look really leaves the database asleep.** One day with `clock` and nothing due, and Neon's page has to show about 4 wake-ups. If Vercel's cache forgets the note more often, each time costs one more. That's part of go-live 1.
2. **Starting a thread in T3 Code from outside.** Nobody has tried it. The adapter is written against a fake first. One try with a real sign-in comes before anything is built on what it answers, and before it goes live. That sign-in is Mike's to give.
3. **Mike's one line in Claude, ChatGPT and Muse.** It needs no code, so it can be tried now. If they don't follow it, Memory changes.
