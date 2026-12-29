# Contributing

`AGENTS.md` says how the code is made. This is about keeping track of the work, and about the pull request that brings a change to `main`.

## Everything is tracked in Linear

Mike wants all work on this project to be in Linear, always. So **no work starts without an issue.** That goes for a fix, a test on a real account, a page of documentation and something for Mike to do, as much as for a new part.

Whoever does one of these says so to the thread that keeps Linear:

- **Starts something:** which issue it's for. If there's none, that thread makes one first.
- **Finishes something:** the commit or the pull request, and what's still missing until it's live.
- **Finds something,** such as a bug, or a thing that nobody has tried: also when it's fixed right away.
- **Postpones or drops something:** why, and until when. A list in a thread or in a file is no place for it.

**A decision by Mike goes into [docs/decisions.md](docs/decisions.md) the same day,** also when he made it in a chat or on a call. Whoever hears it adds the line, changes the spec that it touches, and puts it on its issue. A chat is never the only place that has it.

**A worker that the queue started doesn't tell anybody else.** It reports with the command in its own text, and the queue moves its issue. What it finds on the way goes into that report, or becomes a new task with the other command there.

The thread is "Agent Tools: keep track of all work in Linear", `mcp:launch:14ee30fcbb799665ce82fcd50e2f396ca09538357b5e16a1a0be9268057b7d4c`. A reviewer tells whoever asked for the review, who passes it on. What an issue looks like, its states and who moves it are in [AGENTS.md](AGENTS.md#track-the-work).

**Akira cuts plans with the Tasks tools.** Create the Linear project and its overview with `tasks_create_project`. Add its issues with `tasks_create_task`, with one Difficulty value and Sensitive when it needs careful review. Give the exact numbers or IDs of any blockers, then use `tasks_ask_to_start` so Mike can review the plan.

For a team that needs the labels, list its labels first. Create a missing group with `agent-tools linear create-label --team UPT --name Difficulty --is-group --confirm`. For each missing child (Light, Standard, Hard), pass the group's UUID as `--parent-id` to `create-label`. Create Sensitive by itself with `--name Sensitive`. Leave the team's other labels alone.

**Linear's free plan has room for 250 issues,** and archived ones don't count. When fewer than 30 places are left, that thread archives our own oldest closed issues. The newest 10 closed ones always stay, and so does everything in a plan that runs. Linear archives what's below an issue with it, so one with an open issue below it stays too. Each can be brought back. It never touches another project's.

**Before each go-live,** that thread compares the list with [docs/roadmap.md](docs/roadmap.md) and with what's merged. It reads lists for that, not single issues.

## When something needs Mike

He gets a notification from Agent Tools itself, for four things and nothing else: a question for him, his approval, something to test, or a change that needs more access than we have. Never that something is done.

- **It comes from one place, Claude,** so that he doesn't hear the same from several threads. A thread that needs him sends Claude one block that starts with "**Needs Mike:**".
- **What we need from him is one press, wherever that's possible.** Fill in what an agent can fill in, and give him the link to the page with the button. No form, and no steps on another page. If it takes more than a press, say why, and make an issue for it.
- **The block says** what he should do, why only he can do it, and what waits for it. Everything else goes on meanwhile.
- **It gets an issue in Todo,** with him as the assignee, until he has answered.

## Specs stay true

A spec says how something is, and the code does it. When they differ, one of them is wrong.

- **The spec changes together with the code,** in the same pull request. The part "What changes" says in one line "The spec says the same", or what's different and which issue closes that gap.
- **Before each go-live,** the implementer checks the affected parts of the spec against the code. Each difference is fixed in the code or in the spec, or it gets an issue.
- **A spec for something that isn't built says so at the top.** Then nobody takes a plan for what's live.

## Keep the README map current

When you add a package, page or connector bin, or change a workflow, update the affected [README map](README.md#find-your-way-around-the-repo) in the same pull request. Link to repository paths and to the [specs](docs/specs), [decisions](docs/decisions.md) or [roadmap](docs/roadmap.md) for details.

Run `bun run check:docs` for a quick check of the required README maps, their repository links and Markdown anchors, and the root Bun scripts and built-in CLI commands in their examples. CI runs it through `bun run check:code`.

## Test it without waiting twice

GitHub runs the full suite on the pull request's merge checkout and again on `main` before deployment. Its parallel parts use the test file durations in `tests/timings.json`. Refresh those timings from successful GitHub runs when the parts drift apart. The shared hosted test build belongs to one part of one run. A small task should take under 40 minutes from its start to the merge.

1. **Before the pull request,** run `bun run check:quick`: types, lint, and the test files that your change can reach, without those that take over half a minute. That's a few minutes. When one of the long ones is about what you changed, run it too: `bun test --isolate tests/install.test.ts`.
2. **Run all of them first,** with `bun run check`, only when half the tests depend on what you changed: the database's tables, signing in, or the local stack in `tests`.
3. **Open the pull request with its pictures,** and leave the coverage for later: `--skip coverage="It follows"`.
4. **Wait for GitHub's checks, and put right what they find.** In T3 Code, watch the pull request and end your turn so it can wake you. Merge your own pull request with a merge commit when its required checks are green. Merge `origin/main` into your branch if it is behind, resolve conflicts, push normally and check the updated commit. A queue worker reports its green pull request before merging so the queue can identify owner-only merges, then reports the merge and verifies the deploy. See [the merge rules](AGENTS.md#working-on-agent-tools) for what waits for Mike. Look at why a check failed before running it again.
5. **Then measure the coverage,** with `bun run pull-request` and nothing else. It runs every test once more, which takes about 20 minutes, and it works after the merge too.

On Vercel, `bun ci` uses the pinned Bun and locked dependencies. Its root postinstall generates the connector catalogs and API tools before the build command starts. The hosted build reuses those files. The local `bun run build:mcp` regenerates them for the current working tree.

GitHub checks types on the commit it deploys to production. Next.js also checks types during the build, so Vercel redeploys from the dashboard are covered. The build embeds the Home Connection code ID. The Clerk, notification key and connector app checks use the deployment's own settings and credentials. After a successful Next.js build, the Vercel build command runs the database migrator once against the deployment database.

The hosted production build used by the tests and Vercel fails if Turbopack warns that it traced the whole project. Follow the import trace to the file access and scope it to the files the hosted app needs. A tracing hint is safe for the Graphite user config because the hosted app only checks permission. The calling CLI looks up the user's config under `XDG_CONFIG_HOME` or `~/.config`, with `~/.graphite_user_config` as a fallback.

### When production deploys

On an eligible push to `main`, CI compares the checked commit with the commit recorded on the deployment serving the production domain. It skips the Vercel build when the CLI build is unchanged and the diff contains only `docs/**`, root `*.md` files, or `tests/**` other than `tests/package.json`. The builds read no source or fixtures from those paths. The test manifest participates in the Bun workspace install, so it still requires a deploy. Specs are read from GitHub at runtime.

Changes anywhere else, including workflow files and build scripts, require a deploy. CI also deploys when it cannot verify the previous production commit. A CLI release requires a successful production deploy in the same run.

## Measure queue throughput

Run on an operator machine with an existing database connection in `DATABASE_URL`, an existing `gh` sign-in for the repo, and a current `origin/main`. The report opens a read-only database transaction scoped to the owner ID. Use the disk watcher's `sample.json` from the worker machine with `--disk` if it isn't in `~/.local/state/agent-tools-disk/` on this machine.

```sh
bun run throughput --day --owner "$OWNER_USER_ID"
bun run throughput --week --owner "$OWNER_USER_ID" --json
```

Both views use rolling UTC windows and show the preceding period. Each stage reconciles to the number of approvals made in that window. The delivery rate counts distinct tasks by their deploy time, including those approved earlier. Wait percentiles use elapsed time between observed adjacent stages. The open age uses the last measured stage. A blank percentile has no samples. Model and machine counts are the latest scheduler sample in each quarter-hour across the owner's queue. Disk samples show the existing watcher's warning level. The owner wait section covers queue-related questions, owner-only merges and tool approvals across plans.

Use `--json` for timestamps and each CI attempt. The CI queue statistic uses initial workflow attempts. Failure causes are GitHub job and step conclusions. A merge-main-in count uses main's first-parent history and the PR commits' timestamps. Conflict counts cover PRs seen with a GitHub conflict. If both exact commits are available locally, the report classifies the conflicting paths. Work completed before the new queue records started, resolved conflicts between observations and first pushes outside GitHub's recent event history may have gaps. The report marks known gaps, and `--strict` exits with status 2 when it finds one.

Save observations with `--snapshot` and feed the last one back with `--prior FILE` to keep first-push and conflict observations across collections. Keep the snapshots with the owner's other operational data. To replay a snapshot without network reads, use `--fixture FILE --until 2026-12-28T00:00:00Z`. The tests use made-up queue and GitHub records and deliberately remove stages to check the report's failure status.

## What every pull request has

Mike reviews by these texts, often several in a row and weeks later. So half a minute has to be enough to see what changed, what it looks like and how well it's tested. Each text has these parts, in this order. [The template](.github/pull_request_template.md) has them too, and says what goes in each.

1. **Spec and issues.** The section of a spec in `docs/specs` that the change makes true. If the spec doesn't say it yet, change the spec in the same pull request: see [above](#specs-stay-true). For work on the repo itself, a section of this guide. Then every issue in Linear that it's for. Only link them: no "Fixes" or "Closes" in front of one, because Linear would then move the issue by itself.
2. **Pictures, before and after.** The pages that the change is about, on a desktop and on a phone, and the names of the others that look different. And what the CLI prints, if that changed.
3. **What changes,** as somebody notices it. A few plain sentences.
4. **Test coverage, before and after.** First how much of the changed code runs in a test. That says more than the number for all code.

CI checks this before anything else. If a part is missing, it names it and stops within seconds.

## Make it with one command

Commit everything first, and then:

```sh
bun run pull-request --title "Let an agent in with a preset" --what what.md \
  --spec docs/specs/agent-identities.md#presets --issue UPT-81,UPT-83 --base main
```

`what.md` is the part "What changes", in your words. The command makes the other three, pushes the branch, opens the pull request, and adds its link to the issues. It stops before that if a section or an issue doesn't exist.

`--base` is the branch that the pull request goes into, and the text compares with that one and names it. Once it's open, the command reads it from there. It pushes only the commit that it's about, and never to `main` or `next`.

- **Look at it first** with `--try <folder>`. It then only writes the text there, with the pictures of all pages that look different. The same command without it is quick after that, because the pictures and the coverage of a commit are kept.
- **After a new commit,** run `bun run pull-request` again, without the rest. Let it push that commit: when you do, CI finds the text for the one before, and stops. The command starts it again then, but only once it's through. Only `--pictures` and `--show` have to be there again. It replaces only what it made itself. What somebody wrote there stays, also while it ran. This also works after the merge, for a proof that wasn't ready in time.
- **Name the pages that the change is about** with `--show "Agents"`, and again for more. Without it, the text shows the new pages and those that differ most, up to twelve. It only names the others. More than 100 pictures are never in a text, because nobody looks at that many.
- **On a machine that others use too,** the heavy work waits for its turn by itself. `--queue <command>` names another way to wait.
- **Stop it** whenever you like. Everything that it started ends with it.
- **To leave something out,** say why: `--skip coverage="Only a text changed"`. The reason is then in the pull request. `--skip pictures="..."` works too, and so do both.

It needs `bwrap`, and `gh` and `agent-tools` signed in. For Linear it uses the released `agent-tools`, not the one in your checkout. If there's no browser for the pictures, it says how to install one.

By hand works too: fill in the template. Leave nothing empty.

## How the pictures are made

The command builds both versions: the commit that the branch started from, and the branch. Each runs on its own with the tests' fakes, the same made-up data and the same time, and without a network or your settings. So nothing of anybody's own is ever in a picture.

A page is only shown if somebody could see a difference. The text says how many were compared, and names each that couldn't be. If a page doesn't open in the new version, the command stops and says what's there instead.

**To click through that site yourself,** commit and run `bun run sample`. It prints an address that signs you in, and it stops after 30 minutes or with Ctrl+C.

**Add a page:** a new page needs a line in [`pages.ts`](scripts/pull-request/pictures/pages.ts), and a test fails without one. If it shows something new, add made-up data for it in [`data.ts`](scripts/pull-request/sample/data.ts). When that data doesn't fit a table any more, the text says so.

**What the made-up data can't show,** you can photograph yourself. Put the pictures in a folder, as `Agents.before.png`, `Agents.after.png` and `Agents, phone.after.png`, and add `--pictures <folder>`. They come first, and the command leaves out its own picture of a page with the same name. Never sign in anywhere for that, and never show real data.

**A new tool** needs a call in `tests/connector-cases.ts` or `tests/home-lab-cases.ts` anyway. The command uses the same one to show what the tool prints.

## When nothing visible changes

Run the same command. It then says that all pages are the same, and that's worth knowing. Don't skip the pictures because you expect it.

## How the coverage is measured

Every test runs, on a copy of the code that counts which lines run. It counts in every process that a test starts: the compiled CLI, `serve` and the site's server too. It takes about 20 minutes on T3 Code's machine, and twice that the first time, because the version before has to be measured once too. A measurement is only kept for the next time if no test failed in it.

What only runs in a browser counts as not tested, because no test has one. The installer for the machine at home doesn't count either: `tests/home-connection/vm` tests it, on a virtual machine.

## Where the pictures are kept

On GitHub, as attachments of the pull request, as if you had dropped them into its text. In a private repo, only those who can open the repo see them. Any other address, such as one of a file in the repo, only works in a browser that's signed in to github.com. In an app or a mail, the picture is then missing. So CI refuses a text with such a picture.

- **You can't remove an attachment again.** So look with `--try` first. The command sends each picture only once: it keeps the address in `~/.cache/agent-tools-pull-requests/attachments`, by what's in the picture.
- **Don't use `<picture>`,** or an address that ends in `#gh-dark-mode-only`. GitHub gives those no address that works without a sign-in. A picture has to be readable on a light and on a dark page.
- **If GitHub stops taking them,** the command stops with what GitHub said, and leaves the pull request as it was. It sends the same request as `gh pr edit --attach`, and GitHub only describes that one, not the request. So first compare [`attachments.ts`](scripts/pull-request/attachments.ts) with [what `gh` does now](https://github.com/cli/cli/blob/trunk/internal/attachments/client.go). Until it's fixed, make the text with `--try` and drop its pictures into it on GitHub.

The pictures of 75, 76 and 77 are attachments too. But those three texts also link to longer lists in `refs/pictures/` of this repo, so leave that there. Nothing new goes there.

## Disk space on the T3 worker machine

The [disk watcher](scripts/worker-disk/) reads T3's local database every ten
seconds. When a worker run ends, its PR merges or the thread settles, it
starts the same service as the five-minute timer. A sweep also runs on
startup. There are no T3 scheduled tasks. The timer catches missed events,
including a later change to Done in Linear.

At 20% free the watcher warns Mike and requests a sweep every minute. It
also warns below 40% if the last 30–60 minutes of growth would fill the
disk within six hours. At 10% it tries to cordon the configured destination
and sends one urgent task in Approvals saying whether the stop succeeded.
Failed sends and stops retry. Running workers continue. A recovery to 25%
free without a forecast warning resets the alerts. **Check the cause and
any maintenance first, then uncordon by hand in Machines.** A sample never
releases a cordon. This uses the queue's existing dispatch check and sets
no worker count or quota.

On December 28 the VM had dependency trees of about 819 MiB, much of it
hard-linked, and Next.js builds up to 404 MiB. Turbopack and server chunks
accounted for most of the build. The only candidates are top-level
`node_modules`, `apps/mcp/.next/cache/turbopack` and
`apps/mcp/.next/server/chunks`. A unique dependency file or an unknown
output file keeps its directory. No substantial separate test, coverage,
dist or scratch directory was found. Keep those, shared caches, evidence
and the checkout itself. Even an ended T3 thread can be resumed.

A failed, cancelled or interrupted turn can trigger a check just like a
successful one. All require a unique settled worker, an ended successful
PR watch on that head, one merged PR, no outstanding request or run,
Linear Done and the exact second parent of that PR's merge on local
`origin/main`. A stale ref delays cleanup. Changes, untracked files,
a stash for this branch or tip, a busy checkout, locks, links in the path
or mounts stop cleanup. The service isolates each ignored directory by
rename and checks it again before deletion. A lost race restores it without
overwriting a new directory. If restoration fails, look for the isolated
directory named in the journal under the worktree root. Never purge these
by age. Check the journal after T3 upgrades because its database can change.

### Enable and verify on boris-t3

Use the T3 user, Linux with Python 3.11 or later, Git and the installed CLI.
The normal machine sign-in must read Linear. Check the reviewed merged
checkout without changing anything first.

```sh
python3 -I scripts/worker-disk/watch.py
```

**Mike must authorize the sign-in and grants.** Run
`agent-tools agent add worker-disk` as the T3 user if the sign-in is
missing. Mike opens the printed link, compares the code and allows only
`messages_ask_owner` and `machines_stop_dispatch`. Leave Reads and all
other tools Off. This grant can stop new work on any named destination
with its exact ID. It cannot drain or uncordon one. In
`~/.config/agent-tools-disk.env` put two lines, `WORKER_NAME="..."`
and `WORKER_ENVIRONMENT="..."`, copying the exact T3 destination name
and environment ID from Machines. Neither is a key.

**Starting either unit enables deletion on its first sweep.** After the
grants and the dry run, record free bytes and install from the merged repo.

```sh
df -B1 ~/.t3/worktrees/agent-tools
agent-tools --as worker-disk who &&
agent-tools --as worker-disk machines stop-dispatch --help &&
install -Dm700 scripts/worker-disk/watch.py ~/.local/lib/agent-tools-disk/watch.py &&
install -Dm600 -t ~/.config/systemd/user scripts/worker-disk/agent-tools-disk{.service,.timer,-events.service} &&
systemctl --user daemon-reload &&
systemctl --user enable --now agent-tools-disk.timer agent-tools-disk-events.service
```

Check both units, then compare the free bytes after the next eligible
completion. Look for the issue, output path and net change in free bytes.
Other disk activity and hard links affect that number. Confirm the next
sweep leaves it alone. The journal also records skips and errors.
Outside disk pressure, a failed sweep or 10 GiB of remaining candidate
directories triggers one request to investigate until a clean sweep below
that limit. Shared files count in each directory.

```sh
systemctl --user is-active agent-tools-disk-events.service agent-tools-disk.timer
systemctl --user list-timers agent-tools-disk.timer
journalctl --user -u agent-tools-disk.service -u agent-tools-disk-events.service -n 60
df -B1 ~/.t3/worktrees/agent-tools
```

To stop future sweeps, run
`systemctl --user disable --now agent-tools-disk.timer agent-tools-disk-events.service`.
