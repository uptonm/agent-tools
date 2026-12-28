# Structure of the six next parts

For Claude and the threads that build them. What each part does is in [its spec](specs/), and that isn't repeated here. This page says which modules there are, what they share, and in which order it's built. Where the editor's README has another order, this page counts. The lead changes this page when something turns out differently.

**In short:** 7 shared modules, 9 for the parts, 2 new adapters, and one command for pull requests that comes before all of it. Six steps by hand, each as small as it's useful. The queue builds the rest. Mike uses one before the next is settled.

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

| Module        | Its one job                                                                                        | Used by                                                                     | May import                                                 |
| ------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `clock`       | Looks every 15 minutes, and runs each job that's due, once                                         | The queue, schedules, triggers, today's daily clean-up                      | nothing                                                    |
| `notify`      | Sends one notification to Mike's devices, and knows whether he has looked since                    | Approvals, decisions                                                        | nothing                                                    |
| `texts`       | Splits a text at its headings, shows it safely, marks the words that changed                       | Specs, skills, rules, artifacts                                             | nothing                                                    |
| `decisions`   | Holds what waits for Mike and isn't a tool call, and takes his answer once                         | Plans to start, suggestions, tasks that failed twice, stopped conversations | `notify`, `clock`                                          |
| `inbox`       | Puts everything that waits for Mike in one order, counts it, and shows it to an agent that he lets | Approvals page, the number in the navigation                                | `approvals`, `decisions`, `repo-texts`. Never what answers |
| `suggestions` | Holds a suggested change to a text, and knows whether it still fits                                | Specs, skills, rules                                                        | `decisions`, `texts`                                       |
| `workers`     | The line to whatever runs a worker: start, look, write, stop. T3 Code is the only one              | The queue, Messages                                                         | `packages/t3-code`                                         |

### For the parts

| Module       | Its one job                                                                              | Page              | May import                                                   |
| ------------ | ---------------------------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------ |
| `repo-texts` | Copies the Markdown files of a repo's folder, and saves an approved one as a commit      | Specs, Skills     | `packages/github`, `suggestions`, `texts`, `clock`           |
| `queue`      | Gives out Linear's ready tasks, as many at once as Mike set, and knows how each run went | Tasks             | `packages/linear`, `workers`, `decisions`, `notify`, `clock` |
| `schedules`  | Starts a run when a time or an event comes. The run can open tasks                       | Tasks, second tab | `queue`, the adapters it looks with                          |
| `messages`   | Holds what an agent asks Mike to do or to answer, and what he said                       | Approvals         | `decisions`, `notify`                                        |
| `talks`      | Keeps what agents write about a task, and stops after 10 messages without progress       | Messages          | `queue`, `workers`, `decisions`                              |
| `rules`      | Adds Mike's rules and the names of his skills to the text of every run                   | Rules and skills  | `repo-texts`, `packages/github`, `texts`                     |
| `memories`   | Stores, changes and deletes memories with evidence, and finds them when an agent asks    | Memory            | nothing                                                      |
| `files`      | Saves an agent's Markdown and HTML into one folder of a repo, and shows them             | Artifacts         | `packages/github`, `texts`                                   |
| `sign-ins`   | Says which sign-in on a machine is which agent, and what kind of machine it is           | Machines, Agents  | nothing                                                      |

New adapter: `packages/t3-code`.

### The line to T3 Code

The queue is ours, and T3 Code only runs the workers. Mike wants to be able to replace it. So `workers` has one small interface. It isn't called "runners", because those are the machines that run the builds:

| Call       | It takes                      | It gives back                                                                                                                                              |
| ---------- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **start**  | request ID, text, model, repo | the run's ID                                                                                                                                               |
| **look**   | the run's ID                  | works, asks, done, failed, stopped, out of usage or gone, with the last message and a link to open. Out of usage also says when it's back, if that's known |
| **write**  | the run's ID, text            | nothing                                                                                                                                                    |
| **stop**   | the run's ID                  | nothing                                                                                                                                                    |
| **models** | nothing                       | what it can run, each with its ID and name, for the page where Mike sets the order                                                                         |

- **Nothing of T3 Code's own is in it.** Which level, worktree and project a worker gets is settled inside `packages/t3-code`, from its own settings.
- **Only `workers` may import `packages/t3-code`,** and only in the one file that lists them. Only `queue` may import `workers`, because it's the one that knows what Mike pressed, and later `talks`. The test for `may-import.json` holds both.
- **The queue is tested against a small pretend runner,** which isn't T3 Code's fake. That proves that another one fits. A second real one is built when Mike wants one.
- **Never in T3 Code:** the queue, its order, how many work at once, tries, which model comes next, schedules, approvals, questions to Mike, and the state of a task. Workers ask through Messages. If one asks inside T3 Code anyway, Mike gets a notification with the link, and that's all we do with it.
- **Tools for agents are named for what they do,** such as "start a worker", never after T3 Code.
- **The question to ask each time:** if T3 Code were gone tomorrow, would only the adapter have to be written again?

### For building, not part of the site

| Module               | Its one job                                                                                 | Used by                                         |
| -------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Pull request command | Fills in `.github/pull_request_template.md`: links, pictures and coverage, before and after | Every pull request                              |
| Its picture script   | Takes a page with invented data, on a desktop and on a phone                                | That command, and everybody who looks at a page |
| Its coverage         | Says how much of the changed code is tested                                                 | That command                                    |

One thread builds these first, on the branch `pull-request-proof`, because every builder uses them. Whoever adds a page adds it to the picture script in the same pull request. No part gets a picture script of its own. `CONTRIBUTING.md` will say how it's done.

### What changes in what we have

- **Permissions.** A connector is one kind of toolbox, and Tasks, Memory, Specs and Artifacts are the other. Both have a name and tools, and each tool is under Reads or Writes. So the rows, presets, Approvals for a tool call, Activity, MCP and the CLI work for them without new code. The CLI gets their tools from the site, so it needs no release for them.
- **The phone's bar** becomes Approvals, Tasks, Agents, Activity and More, as the six designs agreed. Connectors moves under More in step 2, together with Tasks.
- **Artifacts need no storage of their own.** They're in `docs/artifacts/` of a repo, private or public, on the branch `artifacts`, which shares no commit with `main`. So `files` has no table, and one file of 1 MB at most fits into a tool call. The branch has no workflows, and GitHub only runs those that are in the pushed commit. Before the first save in a repo, Agent Tools checks that a push to `artifacts` starts no tests and no deploy: see [the spec](specs/specs-and-artifacts.md#where-they-are). On `main`, each saved file would make the next merge run all tests again, and would need the App's way past [the rule for `main`](setup.md#the-rule-for-main), which only Specs uses.
- **`files` makes the path and the words of the commit itself.** An agent only gives the repo, a name of small letters, digits and dashes that ends in `.md` or `.html`, and the text. The branch and the folder are fixed in the code. Right before each save GitHub is asked whether the repo is public, so the tool can tell the agent, and the list and the page can say "Public".
- **The closed box is an answer of the site with rules of its own,** at an address that has nothing else. It has a `sandbox` that allows scripts and nothing more, and lets nothing in or out. So it's closed too when somebody opens that address without the page around it. A sandbox alone doesn't stop a page from going to another address with something in it. So a test in real browsers tries each way out, and a server that listens must hear nothing.
- **Mermaid draws in such a box too,** on its strict level. The strict level alone isn't enough: holes that let foreign HTML in were found in it in 2025 and 2026.
- **A note about a person needs nothing new either.** It's a tool of its own that starts on Ask, with today's 24 hours.
- **`may-call.ts` stays the only place that decides.** It gets one more input: the settings of the agents whose messages the caller has read for its task.
- **`auth/caller.ts` stays the only place that says who is calling.** It learns the sign-ins of agents on machines.
- **The loose files in `apps/mcp` are in three folders now,** `access`, `calls` and `server`, and `schema.ts` is one file for each module. That came first, because it touches what everybody touches.
- **One way to plan a change, in `packages/internal/plan.ts`.** Four threads each wrote their own, for Cloudflare, UniFi, Vercel with GitHub, and the rest. They became one in that same step. Uptime Kuma keeps its own, because its plan needs an open socket.

- **`clock` may be used by every module that has something with a time.** It never knows who they are: they're in `jobs.ts`.

## A decision isn't an approval

`approvals` stays as it is, with its own table, because it makes sure that a call runs at most once. A decision has other rules:

|               | Approval                                              | Decision                                                                            |
| ------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------- |
| What it holds | One tool call                                         | A plan to start, a suggestion, a question, or a task or conversation that got stuck |
| Clock         | 24 hours                                              | None, or a time with what happens then                                              |
| Mike's answer | Yes or no                                             | Yes, no with a sentence, or one of a few answers                                    |
| After a yes   | Runs once. If the end is unknown, it's never repeated | Saved first, then carried out. Repeated until it worked, but not forever            |

- **Every kind of decision has to notice that it's done already.** For a spec, that's the file having the new text. Otherwise repeating it isn't safe.
- **It's tried five times:** at once, then after 15 minutes, 1 hour, 4 hours and 12 hours. After that it's back in Approvals, says what's wrong in the service's own words, and offers **Try again** and **Drop it**. When it's about something else by now, **Try again** is only there if the answer still counts. The same goes for one with nothing left to decide, once its kind has said that trying again can't help.
- **It comes back at once when trying again can't help,** such as when the file is gone or the text no longer fits. A service that says it isn't allowed is no such case, because Mike can put that right.
- **Until it worked, it doesn't look done.** The page says "Not finished yet" and when it's tried next. When a kind just has to wait, such as while others are changing the text, it says why in our own words.
- **An answer counts for what Mike saw, and for nothing else.** When something has changed since he opened the page, he has to look again. One case is different: an agent that keeps changing its own suggestion doesn't stop him from answering another agent's. Each kind of decision says when that's so, and compares once more before it changes anything.
- **Approvals shows everything in one order:** what agents want to do, plans to start, suggestions, questions, conversations that stopped, and tasks that failed twice.

**No tool can answer a decision,** over MCP or the CLI. Only the page can, with Mike's own sign-in.

## The clock and the database

The plan is made as if Neon is on the free plan. That has 100 compute hours a month, and when they're gone, the site stops until the next month. The smallest database uses a quarter of one for each hour that it's awake, and it stays awake for 5 minutes after the last question. Nobody can change those 5 minutes on that plan. Checked on December 24, 2026.

**So a look must not ask the database whether something is due.** A look every 15 minutes that does costs 61 of the 100 hours.

- **`clock` keeps the time of the next job outside the database,** in Vercel's Runtime Cache. Whoever saves a schedule, a try or an end date tells `clock`, and it notes the earliest one. A look reads that time, and ends there if it hasn't come.
- **The note may be missing or wrong, and nothing gets lost.** It counts for 6 hours at most, and then `clock` asks the database and writes a new one. Without a note, only a look in the first 2 minutes of an hour asks. From Vercel that's one, so a cache that keeps nothing costs 24 wake-ups a day. Somebody else who calls all the time can then keep the database awake for 7 minutes of each hour, because nothing can count without a note. A job can be late by 6 hours, and never forgotten.
- **Triggers look without the database too.** For GitHub and Vercel, the key belongs to the site and isn't in the database: they only need the ID of the installation, which is no secret. Uptime Kuma and Beszel need a saved password. `clock` keeps those next to the note, encrypted as in the database, for 6 hours at most. Disconnect removes them first, and says so if that fails. The database only wakes up when something changed since the last look.
- **Nothing that Mike asked for is ever held back by a number of ours.** That's a schedule, a trigger, a start that waits for a free slot, the end of a run that frees one, a task that's taken back, and a yes of his that still has to be carried out. A look runs them whenever they're due, however often the database woke up that day. After one failed, it waits an hour or longer before it tries again, as today.
- **Only our own work has a limit:** 40 wake-ups a day for the clean-up and for a note that's missing or too old. They have a count of their own, so neither can use up what the other needs. When it's reached, our work waits for a look that something else brings, or for midnight UTC. A job is Mike's unless it says that it's ours, so forgetting to say it holds nothing back.
- **Anybody can call the address, and it does nothing but what's due.** With a note, a look only wakes the database when something is due, and a job that has just run isn't due again for 15 minutes. So a stranger can only bring forward what would have run anyway. Vercel's new Schedules can call a private function without a key. They're in beta, so `clock` moves to them once they're out of it.
- **While a worker runs, each look wakes the database.** The sign-in for T3 Code stays there and nowhere else. That's about 20 of the 100 hours a month for 8 hours of work each night, and 61 around the clock. It's fine until step 6, and gets measured before.
- **When the month's hours get tight, the page for schedules says so early,** with about how many of the 100 are used and the day they'd run out at this pace. Nothing is skipped because of it. The number is worked out from the calls in Activity and the looks of `clock`, so it's an estimate. Neon knows the exact one, but asking it takes a key, and a new key waits for Mike.

|                                                | A day                                        | Compute hours a month |
| ---------------------------------------------- | -------------------------------------------- | --------------------- |
| Nothing is due                                 | 4 looks, because the note ends after 6 hours | 2.5                   |
| 10 schedules, and 5 times something happened   | 15 more                                      | 9                     |
| **Together, on a usual day**                   | 19                                           | **about 12**          |
| 5 more schedules, each 6 times a day           | 30 more                                      | 19                    |
| The worst that `clock` can do                  | 96, so every look wakes it                   | 61                    |
| Left for Mike and his agents, on the worst day | awake for 5 hours                            | 39                    |

The queue isn't in this yet: see above.

**What this doesn't solve:** agents that call tools for more than 13 hours a day, every day, use up the free plan without any clock. When all 100 hours are gone, Neon stops the database until the next month, and with it the site. Neon's page shows how much is used, and I look there one week after step 2.

## Migrations

All of them only add. One for each step that needs one, made by the lead after the branches are together, so two threads never make the same number. From 0021 on, the number is whatever comes next on the day.

| Number       | Adds                                                                                     | After a rollback                                                                                       |
| ------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 0014 to 0017 | Home Connection's sign-in, presets, the pause, Google's question. Live                   | As told with each                                                                                      |
| 0018         | What each agent may do with each tool: Reads, Writes, and the custom tools               | No agent may do more than before the update                                                            |
| 0019         | `decisions`, `suggestions`, `devices`, `jobs`. Live                                      | What waits stays saved. Nobody can answer it until we're back                                          |
| 0020, step 1 | `messages`, for what an agent sends to Mike                                              | Messages stay saved. Nobody can send or answer one until we're back                                    |
| Step 2       | `repo_texts`, `kept_approvals`, one table for runs and one row of settings for the queue | The tasks are in Linear and the specs in their repos, so nothing is lost                               |
| 0025         | `connection_picks`, which repos are switched on                                          | The tools reach every repo again that the App sees. The switches stay saved, and count once we're back |
| Step 5       | `agent_sign_ins`, and the kind of a machine                                              | An agent with such a sign-in is signed out. It never becomes Mike                                      |
| Later        | `talks`, `message_reads`                                                                 | Agents can't write to each other. What they wrote stays saved                                          |
| Later        | `schedules`                                                                              | Nothing starts by itself                                                                               |
| Later        | `memories`                                                                               | Agents can't store or recall                                                                           |

The settings of a new part need no migration: they have a name of their own in the tables we have, and an older version treats one it doesn't know as Off.

**A rollback of the sign-ins signs a Guarded machine out.** The version before doesn't know that its sign-in stopped being Mike, so that sign-in is marked as signed out as well. It never becomes Mike again.

## Order

What Mike can do after each step is in [the roadmap](roadmap.md#the-order), and why is in [his decisions](decisions.md). Notify is live. **Only these six are built by hand, and the switch for each repo, which came after this plan. The queue builds everything after them,** once it's more than [an idea](roadmap.md#ideas).

|     | Step                                       | What goes live                                                                                                       | Who builds it                  |
| --- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 1   | Messages to Mike                           | An agent tells him something, or asks him. He answers on the page                                                    | Messages                       |
| 2   | The thin queue, and Specs                  | `queue`, and `workers` with T3 Code behind it. `repo-texts` as it is                                                 | Tasks, Starting work, Specs    |
| 3   | The real try with T3 Code: **worked**      | `t3-code` in the list of connectors, so Mike can connect it                                                          | Starting work                  |
| 4   | The first full loop                        | His yes starts the tasks of a plan. A second model reads each change, and a merge that breaks the site is taken back | Tasks, Starting work, the lead |
| 5   | Identity, and a check of T3 Code's machine | `sign-ins`, by itself, so a rollback takes nothing else along                                                        | Identities, the lead           |
| 6   | The queue runs without him watching        | Nothing new. It takes step 5, and his yes to each plan stays                                                         | The lead                       |

- **Each thread finishes what's in these six and starts nothing else.** Whatever it would do next is an issue in Linear: for the queue when it's clear, and otherwise an idea.
- **Each step goes out as small as it's useful, and he uses it before the next one is settled.** What he says then may change the ones after it. Nothing gets polished that he hasn't used, and there's no rule for a case that he hasn't met.
- **After step 4 the whole loop works for the first time.** He tries it on a small, real plan before anything is built on it.
- **Nothing starts without a yes of his.** One yes stands for all tasks of a plan. It counts for the texts he saw, like every yes. What a worker does counts as him until step 5, which is why 5 comes first. The worker gets the text he saw, and not a link to look it up.
- **The queue never starts an idea,** also when somebody marks it as ready by mistake. That's one check in `queue`, and the only code for it.
- **What a worker adds inside its own plan may start,** when he has approved that plan. Anything else that an agent adds waits for his yes. So `queue` notes which run added a task.
- **His answer reaches a worker through `write`.** It goes to the run that asked, and nowhere else. An agent that could name any thread could have his words sent to one that may do more than itself.
- **When a worker's request ends after 24 hours,** the task waits for Mike, and that's no failed try.
- **A deep security review is only for what decides who may do what, or handles keys.** The same goes for tests that break something on purpose. For the rest, normal tests and one read by the lead.
- **Home Connection's narrow sign-in,** the first step in the spec for the CLI, is live already.

### What a task leaves behind

The next worker is usually a new one, and may be another model. So a task never counts on anybody remembering it. What's saved with it has to be enough to go on:

- the text that Mike said yes to, as he saw it
- the branch or the pull request, with everything pushed
- the last report: what's done, what's left, and what didn't work
- his question and his answer, if there was one

`queue` keeps all four, and gives them to the next worker.

## How many can work at once

This container has 12 GB since today. T3 Code, all sleeping threads and `/tmp` take about 3.3 GB. A type check takes 0.6 GB for a second. A heavy run may take 1.5 GB. A builder who runs the site with a database and a browser needs about 1.5 GB. That last number is an estimate.

- **Three builders at once,** next to the lead and one reviewer.
- **Two heavy runs at once,** the second only while 4 GB are free. One command gives out both places.
- **Looking at the site in a browser counts as a heavy run.**
- **Later steps are built while earlier ones wait to go live,** so nobody waits. A review starts when a builder is done.

## Going live

- **GitHub's minutes are what runs short first.** There are 3,000 a month with GitHub Pro, and a step takes about 42: around 20 for the pull request, and 22 for `main` with its deploy. About 19 of each are the same tests. That's about 70 pull requests a month, so two a day.
- **`main` is always tested itself before a deploy,** also when it has exactly the files that the pull request passed with. The pull request was tested together with what `main` had then, and `main` can lose something again before the merge. Until December 26, `main` left the tests out in that case, to save minutes.
- **Leaving out tests that a change doesn't touch isn't worth it.** Then `main` would have to run everything after the merge, so it saves no more, and a mistake shows up after the merge instead of before it.
- **Several finished tasks go up in one pull request.** That's what saves the most. The queue collects them on one branch, with one commit for each. They stay apart on `main` too, so one can be taken back alone.
- **A change that only touches a spec runs nothing** on `main`. The next pull request checks it with everything else.
- **Everything else goes to a branch without a pull request.** Pushing there costs nothing, because the checks only run on a pull request and on `main`. The full tests run here first, so GitHub's rarely find something new.
- **In December, what's left is for steps 1 and 2,** in as few updates as make sense, with enough kept for one repair. When they're used up, updates [go live from our own machine](../README.md#when-githubs-minutes-are-used-up).
- **Each pull request shows what it changes:** pictures and coverage before and after, and links to its spec and its Linear issues. All of that is made here on this machine, so it costs no minutes.
- **Before each merge, Mike gets the few things that only he can test,** as steps for his phone.
- **Implementation agents merge their own pull requests after required checks pass.** See [the merge rules](specs/tasks.md#from-a-pull-request-to-the-main-branch) for what waits for Mike.
- **Mike reads it all once it has landed.** A merge doesn't wait for a yes. These still do: what costs money or accepts terms, deleting something that isn't ours, DNS, new keys, and weakening a security check.
- **Claude also reads these, because they decide who may do what:** `decisions`, `toolboxes.ts` and `may-call.ts`, `sign-ins`, `workers`, who gets which memory, and the closed box for pages in Artifacts.

## To find out before anyone builds on it

1. **That a look really leaves the database asleep.** One day with `clock` and nothing due, and Neon's page has to show about 4 wake-ups. If Vercel's cache forgets the note more often, each time costs one more. It can be looked at since Notify is live.
2. **Starting a thread in T3 Code from outside.** It worked on December 25, 2026, on Supervised: see [starting work](specs/starting-work.md). A worker on Auto, and the words that T3 Code uses when a model is out of usage, are still to be seen for real.
3. **Mike's one line in Claude, ChatGPT and Muse.** It needs no code, so it can be tried now. If they don't follow it, rules, skills and memory stay with the runs on T3 Code.
