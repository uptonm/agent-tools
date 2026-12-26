# How the lead worked

**Archived on December 26, 2026.** Mike retired this role. The current process is in [Contributing](../../CONTRIBUTING.md#test-it-without-waiting-twice) and [Tasks](../specs/tasks.md#from-a-pull-request-to-the-main-branch).

This is for whoever takes over from me, on any model. You're **the lead**: you bring finished branches to live, in the right order, and keep the live site healthy while others build.

Written on December 25, 2026. Part 3 is from 9 PM ET. Check it against GitHub before you act on it. Times here are ET. This machine's clock is UTC, five hours ahead.

**Read these first:** [AGENTS.md](../../AGENTS.md) (how code is made), [CONTRIBUTING.md](../../CONTRIBUTING.md) (issues, pull requests, when something needs Mike), [what Mike decided](../decisions.md), and [what happens on a merge](../../README.md#what-happens-on-a-merge). I don't repeat them here.

**Who is who.** Mike owns all of this and rarely types in our threads. "Claude" is the thread that works with him and passes his words on. Workers are agents that build one thing. The **queue** is a part of Agent Tools itself: it starts workers in T3 Code for tasks that Mike approved, and merges what they made.

## 1. From a finished branch to live

Mike's standing word: "You don't need my approval. Just keep merging as you go, and I'll review once it's all landed."

**These always wait for him:** what costs money or accepts terms, deleting what isn't ours to throw away, DNS, new keys, and weakening a security check. Tell Claude in one block that starts with "**Needs Mike:**", and go on with something else.

1. **Somebody else reads it.** Whoever wrote it doesn't review it.
   - If it decides who may do what, or handles keys: one security review by Claude Fable 5.2 or GPT-6.3 Astra. Give it the commit, what changed, the questions that matter, and "change nothing". Then I read that part, and Claude does too. Break each such check once on purpose and see its test fail.
   - Everything else: normal tests, and one read by you. Not more. Mike doesn't want rules for cases that he hasn't met.
2. **Take in `main`** (`git merge origin/main`). Look for conflict markers before you commit. Two branches with a migration: the one that goes live first keeps its number, and the other generates its own again.
3. **Run the tests that the change can reach,** through the shared places (part 2). All of them only when the database's tables, the sign-in or the local stack changed: GitHub runs them all anyway.
4. **Look at the pictures** of every changed page, on a phone and on a desktop. Ask of each button what it calls.
5. **Open the pull request** with `bun run pull-request`, as [CONTRIBUTING.md](../../CONTRIBUTING.md#make-it-with-one-command) says. The coverage can follow later: `--skip coverage="It follows"`. Afterwards check that the text still ends with the line that says who generated it. Link it in T3 Code, and watch it until it's merged.
6. **Merge at the exact commit** when every check is green: `merge-and-watch.sh <number> <full commit>`. One at a time, never while `main` still has a run. While the queue has a task open, merge between two of its tasks: `gap-merge.sh` waits for that.
7. **Watch the deploy.** The same script waits until something new is live, looks at the site from outside, and goes back to the version before if that fails twice. After going back, new merges don't go live until `vercel promote`: see the README.
8. **Look at the live site** with `health/check.sh` and a copy of the newest `health/after-*.sh` for what this change could break. They only read:
   - Is `main` green, and is that commit what's live?
   - Are visitors and made-up tokens refused everywhere?
   - Do saved keys still open? Does one read work with the CLI and one over MCP?
   - Did the migration run, and are every agent's settings the same as before? Save them before the merge with `health/levels.sh`.
   - Are there new errors in the log?
   - **If something is broken, go back first and look for the reason afterwards:** `vercel rollback <deployment> --yes --scope mike-uptons-projects`. Write down the live deployment's address before each merge.
9. **Afterwards, in one go:**
   - Move the issues of the pull request to Done, and attach it to each. Done means live, not merged.
   - Add it to UPT-150, where Mike reviews what has landed: `agent-tools linear attach-link --issue UPT-150 --url <address> --title "Pull request 85" --confirm`.
   - Tell the thread that keeps Linear what started, ended, turned up or waits, and Claude the same in a line or two. Say nothing when nothing changed.
   - Specs: a merge that changes a spec leaves the new text waiting for Mike on Specs. Only he accepts it. Don't chase him: workers build by what he accepted, and are told what differs.
   - A new CLI version comes by itself when the CLI changed. Mike's machine at home only updates when he runs the upgrade, so tell Claude when that matters.

**GitHub's minutes:** 3,000 a month, counted again from January 1 (7 PM ET on December 31). About 2,020 were used at 4:15 PM ET on December 25. A pull request costs about 31, and up to 58 when `main` moved in between. Keep 200 back and never buy any. `minutes.py` counts them. When they're used up, updates go live [by hand](../../README.md#when-githubs-minutes-are-used-up).

## 2. What's on this machine

T3 Code's machine: 8 cores, 12 GB of memory, a disk of 96 GB that's 75% full. Many threads share it.

### Rules for sharing

- **Heavy commands** (the site, Postgres, the compiled CLI, pictures) go through `/home/t3code/.cache/att/heavy <command>`. It has two places and waits for one. The second is only given out while 4 GB of memory are free. The queue's workers use the same two. What runs in it is what the system ends first when memory runs out, before any agent, and it gets 4 GB at most.
- **`export TMPDIR=/home/t3code/.cache/att`,** always. `/tmp` is memory, and it ran full once.
- **Bun** is at `/home/t3code/.bun/bin`. In a new checkout, run `bun install --frozen-lockfile`, and link Postgres once (`tests/link-postgres.ts`).
- **Tests that start `serve` or a local connector run without a network,** or they search Mike's real home network. `closed.sh` does that.
- **Never two runs in one checkout,** and never `--bail`.

### Checkouts that count

| Folder                                                                                               | What it's for                                                                                            |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `~/.t3/scratch/2026-12-23-repo-uptonm-agent-tools-context-fc43f8a4`                                  | My thread's own folder. It's linked to the Vercel project: run `vercel` there. Leave its branch as it is |
| `~/.cache/att/press`                                                                                 | `next-up`, pull request 85, which is live. Free                                                          |
| `~/.cache/att/repos`                                                                                 | `github-repos`, pull request 92, which is live. Free                                                     |
| `~/.cache/att/sign-ins`                                                                              | `run-agent`, pull request 95, which is live. Free                                                        |
| `~/.cache/att/ground`                                                                                | `api-tools-ground`, the next pull request                                                                |
| `~/.cache/att/next-words`                                                                            | `faster-tasks`, which is live                                                                            |
| `~/.cache/att/api-tools`                                                                             | `api-tools`, the notes and base for the generated tools                                                  |
| `~/.cache/att/handoff`                                                                               | This text                                                                                                |
| `~/.cache/att/light`, `~/.cache/att/versions`, `~/.t3/scratch/2026-12-24-collected-test/agent-tools` | Only for test runs by `light.sh`, `closed.sh` and `slow.sh`. Nobody edits there                          |
| `~/.t3/worktrees/scratch/…`                                                                          | One for each agent that was started with a checkout of its own                                           |

`git worktree list` has them all. Many belong to reviews that are over. Look at what's in one before you remove it. `~/.cache/agent-tools-pull-requests` (7 GB) has the pictures and coverage that `bun run pull-request` saved.

### My scripts

In `~/.cache/att/lead/scratchpad`. They're not in the repo. Read one before you run it, and never edit one while it runs.

| Script                                                                       | What it does                                                                                            |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `merge-when-green.sh <pr> <commit>`                                          | Merges at that commit once all checks passed. Stops at a red check or a moved branch                    |
| `merge-and-watch.sh <pr> <commit>`                                           | The same, then watches the deploy, goes back if it's broken, and looks at the live site                 |
| `merge-near-main.sh <pr> <commit> <main>`                                    | The same as the one above, as long as `main` has only got new texts under `docs/` since that commit     |
| `gap-merge.sh <pr> <commit> <task branch> <next task>`                       | Waits until the queue merged that task and `main` is green, then merges mine before the next one starts |
| `light.sh`, `slow.sh <test>…`, `closed.sh <commit> <test>…`                  | All light tests in two halves, heavy ones one by one, and heavy ones without a network                  |
| `health/check.sh`, `health/after-83.sh`, `health/levels.sh`, `health/via.sh` | The live checks from part 1                                                                             |
| `health/real-live.sh`                                                        | Prints each step of the running plan for 29 minutes, also into `lead/real-loop.log`                     |
| `health/on-at-start.ts`                                                      | Which repos the migration of `github-repos` would switch on                                             |
| `minutes.py`                                                                 | GitHub's minutes this month                                                                             |

A script that asks the live database runs like this, from my thread's folder: `vercel env run -e production --scope mike-uptons-projects -- bun --cwd apps/mcp <script>`. It gets the database's address and every setting that Vercel lets out. The 21 secret ones, such as the apps' keys, stay on the site. Only read, print names and counts, and never a value.

My notes are in `~/.cache/att/lead`: `STATE.md` (a diary, the end is the newest), `first-plan-report.md`, and a folder `pr-…` for each pull request with its text and the command that makes it.

### What's signed in here

| Program                         | As whom                                    | What it could do                                       | What you do with it                                                                                       |
| ------------------------------- | ------------------------------------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `gh`                            | Mike's GitHub account                      | Everything in his repos, workflows included            | Our repo and the test repo only. Never change the rule for `main`, and never ask for more rights          |
| `vercel`                        | Mike's Vercel account                      | Deploy, go back, read all settings and secrets         | Look, go back, promote. Nothing gets deleted there. `REDEPLOY_TEST` stays                                 |
| `agent-tools` (`~/.local/bin`)  | This machine, which counts as Mike himself | Every hand-made tool of every connector, with no limit | Read for live checks. Write only in Linear, only for our issues. Nothing on his other accounts or devices |
| The coding agents' own sign-ins | Mike's plans at Claude, Codex and Cursor   | Start agents                                           | Only through T3 Code                                                                                      |

Where secrets are: the site's own are settings of the Vercel project, and what users saved is encrypted in its database. [setup.md](../setup.md) names each one. The GitHub App's key is there too: don't look for it. T3 Code's sign-in on the site gets renewed at each use, so using it anywhere else breaks it.

**Not ours, don't touch:** `home` and home.uptonm.dev, other Cloudflare tunnels and DNS records in that account, the Google project's branding and scopes, Clerk's settings, and the Linear projects Atlas and Hermes Swarm. Ours start with "Agent Tools: ".

## 3. What's in the air right now

**Live:** `main` at `027c3dce` (pull request 95, sign-ins for agents on machines) since 9 PM ET on December 25. The way back is the deployment `agent-tools-m8tn2nmdy-mike-uptons-projects.vercel.app`, from pull request 92. The ground of the API tools (UPT-302) goes out with the pull request that this text is in.

### The queue's plans

**Never do the queue's work by hand:** a merge by you would hide what's wrong with it. Watch it, and write down what happened in `first-plan-report.md`. Your own pull requests go out between its merges, with `gap-merge.sh`.

- **"Agent Tools: First tasks from the queue"** has UPT-238, 265 and 264. The first two are live. 264 is pull request 89: five readers each found something true, each time something rarer.
- **"Agent Tools: tools for Akira"** has UPT-340 to 344. Akira wrote it, and Mike said yes to each. 343 is live, 340 and 344 are the pull requests 90 and 94. Mike's answer for another task closed 341, so ask Claude whether it comes back. Its branch stays. 342 waits for the ground, below.
- **"Agent Tools: right model for each task"** has UPT-345 to 348, with Mike's yes. They change the queue itself.
- **A conflict with `main` goes back to the task's worker by itself** since pull request 92. The first one did, 34 seconds after the deploy.

### In the order they go live

| #   | Branch                      | What's in it                                                                                                                                                                                                                                                                                   | What it waits for                                                                                                                                                                   |
| --- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `api-tools-ground`, UPT-302 | The ground for tools generated from a service's API, with Spotify. One migration                                                                                                                                                                                                               | This pull request. `apps/mcp/activity/list.ts` of UPT-341 has to use `findShownTool` if that comes back                                                                             |
| 2   | `platform-agent`            | T3 Code as a normal connector, and Agent Tools as an agent with its own fixed access                                                                                                                                                                                                           | Part 1 goes right after 1. Its thread says when it's ready, then a security review                                                                                                  |
| 3   | Connectors in bundles       | Discord, Linear and Google (`api-tools-discord-linear-google`). Vercel and GitHub (`api-tools-vercel-github`). Cloudflare (`api-tools-cloudflare`). UniFi and Protect (`api-tools-unifi-protect`), and on top of it Sonos, Beszel, Home Assistant and Uptime Kuma, with one release of the CLI | 1 and 2, or January 1. A security review by a model that hasn't seen it for each bundle: the first one found real gaps in Discord, Linear and Google. One commit for each connector |

**GitHub's minutes decide the order until January 1.** About 2,700 of 3,000 were used at 9 PM ET on December 25, and 200 stay back. A pull request costs 26 to 31, and twice that when something else was merged since its checks. Claude decided: 1 goes alone, so that it can go back alone. The rest is the queue's. Testing something here first saves none: a merge into `main` runs all tests there unless the pull request did.

Clerk's own connector (UPT-317) waits for Mike's yes to its spec and for a key. Graphite and text to speech can go on, now that the sign-ins are live. `boris-runners` and `next-repo-texts-allow` are on hold: leave them.

### What I promised

**To Claude:**

- He makes a call with his own sign-in, now that 85 is live. If one of Mike's agents is refused with "Refused a session of" in the log, go back first.
- The report on the first plan: for each task when it started, its worker, reader, checks, merge and second tries. Put in that the second reader found in 56 seconds what Claude and I had both missed.
- Look at a thread a minute after it started, and then every 20 minutes. All Grok threads ended at once twice on December 25: first because memory ran out, then because Cursor's weekly limit did. Read the error in the thread before you say which. GPT-6.2 Sol builds the connectors since then.

**Each new tool's first call is its try.** They can't be tried from here before that, because our apps' keys are only on the site. A refusal is the answer, with no way around it. One more yes of Mike's: **one pull request in `uptonm/agent-tools-test`** for the four GitHub calls that need one, once those tools exist: draft and ready, update the branch, answer a comment on a line, resolve a thread. Close it without merging. The results go into `next-tasks.md`.

**To the thread that keeps Linear:** how long UPT-264 took from its start to the merge. UPT-299 closes when that's under 40 minutes.

**Later:** the coverage of 84, 85 and `faster-tasks` (each folder `pr-…` has its command). The plan with the 15 tools that workers need most (UPT-319 to 333) starts on January 1 at the earliest, and Claude asks Mike. When the weekly security check is built, its standing plan must not leave the queue when it's empty.

**The list for Mike,** which is only given to him through Claude: his yes to the drafts on Specs, and what may be deleted when he says so (five test threads and two folders in his T3 Code, and the copies `~/.t3/userdata/settings.json.before-workers.*.bak`). Since the sign-ins are live: he sets Tasks to Allow for Unnamed on T3 Code's machine, and then guards that machine.

### Rules that I set myself

- One pull request for several finished branches, when that saves minutes and nobody has to wait for it.
- A clash in the text of two specs is settled by the newer decision in `decisions.md`, never by the newer commit.
- No push to an open pull request until the new commit has its pictures and coverage. Otherwise the text check stops the run.
- Reviewers get a checkout of their own and run no full test suite. Builders push their branch, and never to `main`, and open no pull request.
- A task for another agent says: where to start, what to do point by point, which tests, what never to do, and what to report.
- A repo that's switched off while a worker is in it lets that worker finish, and nothing gets merged there until it's on again. "A repo's rules" on GitHub gets Off and Ask, and its row says that there's no Allow. Claude agreed to both.

## 4. The most expensive lessons

1. **Read the numbers of a test run before you say that it passed.** "Done" isn't "0 fail".
2. **A commit pushed before its proof stopped the checks,** once for me and once for a worker. About 35 minutes each.
3. **Find out why a check failed before you run it again.** A run costs 30 minutes of GitHub's.
4. **Green tests don't show that a button works.** T3 Code's page had one that couldn't connect anybody. The picture showed it.
5. **Let somebody else read, also when two have read it already.** The queue's second reader proved that in 56 seconds.
6. **Tests searched Mike's real home network on every run.** Nobody noticed until somebody listed the addresses.
7. **`git commit -a` after a failed merge saves the conflict markers.** I pushed them.
8. **`/tmp` ran full, and tests died for no visible reason.** Look at the memory and the disk first.
9. **Look at the live settings before the merge, too.** Without a "before", nobody can say whether a deploy changed what an agent may do.
10. **GitHub's machine isn't ours.** It may use Docker, and has `sudo` without a password. Tests that look at the machine were green here and red there.
11. **My times were too early nearly every time, and once in the wrong zone.** Say what has to happen first instead.

## 5. When Claude is out

### What stops

- **My thread and Claude's.** Both run on Claude. What they wait for no longer wakes anybody.
- **Everything that my thread runs in the background:** the monitors (at most 30 minutes anyway) and `gap-merge.sh`. A half-done merge can't come of it: it either merged or it didn't. The deploy goes on at GitHub by itself. Only the look at it, and the way back, are missing.
- **Reviews by Fable 5.2,** and the thread that keeps Linear.
- **The queue's first builder,** Claude Opus 5.6. The queue itself runs on Vercel and goes on: it takes the next model in Mike's order. When all are out, it waits for the first reset. Don't change the order: it's his.

**What goes on:** the site, everything that's live, threads on Grok and Codex, and GitHub's checks.

**Who does what then.** My suggestion, which nobody has decided:

- GPT-6.2 Sol and Grok 4.7 build, pages included. One reads what the other wrote.
- GPT-6.3 Astra does the security reviews, and hard designs. It never designs pages.
- **What decides who may do what doesn't go live without a review by a strong model.** If neither Fable nor Astra is there, that branch waits. Everything else goes on.
- Codex was out until 9:16 PM ET on December 25. Muse couldn't run in T3 Code that day: `orchestrator_capabilities` said that this machine's policy doesn't allow it. Only Mike can change that.

### The first ten minutes

1. **Get the context.** A thread in T3 Code can go on with another model and keeps its messages: the builder of the ground did that on December 25. So either switch my thread (`mcp:b4db82b3-b1f0-45cb-ac3c-e59ffc43f8a4`), or start fresh with this text. Then read the last 60 lines of `~/.cache/att/lead/STATE.md`.
2. **See what's live:** `bash ~/.cache/att/lead/scratchpad/health/check.sh`. It takes under a minute.
3. **See what's open:** `gh pr list -R uptonm/agent-tools` and `gh run list -R uptonm/agent-tools --limit 5`. If `main` has a run, wait for it before any merge.
4. **See what the queue does:** `bash ~/.cache/att/lead/scratchpad/health/real-live.sh`, or the Tasks page.
5. **See who works on what:** `t3_thread_list` with all projects. For each branch in part 3, find its thread. One that stopped because its model is out goes on with Grok or Sol: tell it to look at `git status` and the last commits first, and to finish what's begun.
6. **See whether a script still waits to merge something:** `pgrep -af gap-merge`. Start it again only when it's gone.
7. **Say that you're the lead now,** to the thread that works with Mike and to the one that keeps Linear (`mcp:launch:14ee30fcbb799665ce82fcd50e2f396ca09538357b5e16a1a0be9268057b7d4c`). If that one is out too, note in STATE.md what it has to add later.
8. **Then go on with the first row in part 3 that waits for nothing.** Merge nothing that you haven't read.

To wait for a pull request, watch it in T3 Code and end your turn. It wakes you. Don't sleep, and don't ask GitHub in a loop.
