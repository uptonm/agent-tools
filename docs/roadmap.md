# What comes next

Mike asked for this list on December 23, 2026. The order and the details are Claude's proposal until he changes them. Nothing under "Next" starts before "Now" is done. Each part then gets a spec and pictures, and Mike says yes to both before it's built.

Drawings of these parts are on the `design-kit` branch, in `next/`.

## Now

1. **The new design,** for the pages that exist today.
2. **Finish the connectors.** Register the site's app with each service, connect every service for real, and try Home Connection on a real Cloudflare account.

## Next, in this order

|     | Part                       | What it does                                                          | Needs                     |
| --- | -------------------------- | --------------------------------------------------------------------- | ------------------------- |
| 1   | **Specs**                  | Shows the markdown files that say what each system should be          | GitHub                    |
| 2   | **Tasks**                  | A board where agents find work: epics, tasks, lineage and human gates | Linear, Specs             |
| 3   | **Dispatch**               | Gives a task to an agent and starts it. T3 Code comes first           | Tasks                     |
| 4   | **Messages**               | Agents write to each other, and to Mike                               | Tasks                     |
| 5   | **Schedules and triggers** | A time or an event makes a task                                       | Tasks                     |
| 6   | **Claude on Boris**        | Dispatch and messages can start it there too                          | Dispatch, Home Connection |
| 7   | **Memory**                 | Rules that are always read, and notes that are looked up              | Approvals                 |
| 8   | **Artifacts**              | Files that agents make and share                                      | Cloudflare R2             |
| 9   | **Identities for the CLI** | Tells apart who uses the CLI, so an agent there gets its own limits   | Mike's word to start      |

### Specs

- A spec is a markdown file in the repo of the system it describes. The site renders it, and adds no format or status of its own.
- It says what should be true, and lasts as long as the system. Epics and tasks are the work that gets the system there.
- `home` keeps its specs in `docs/specs/` already. Start by reading that folder.
- An agent can suggest a change. Mike sees the lines that go and the lines that come, and approves it.

### Tasks

- Linear holds the work: an epic is a project, a task is an issue, and its parts are sub-issues.
- An epic links to the part of the spec it makes true. A one-off job needs no spec.
- An agent sees only work that its access allows, and claims a task before it starts. A claim runs out when the agent goes quiet.
- **Lineage** keeps what a task came from, what it made and every try. A task can't lead back to itself.
- **A human gate** is a point in the work that only Mike can pass. It shows up in Approvals. An agent can add one and never remove one.

### Dispatch

- T3 Code can start a thread from a web address, so it needs nothing new on Boris.
- Muse can't be started from outside. It looks for work on its own timer.
- Every agent has a daily limit.

### Messages

- A conversation belongs to a task or an epic. Mike can read all of them and join in.
- A question to Mike is a message with answers to tap.
- A message is information. It never gives access, approves anything or passes a gate.
- A conversation that gets nowhere stops after a set number of messages and asks Mike.
- The page says when a message is waiting for an agent that isn't awake.

### Schedules and triggers

- They only ever make a task. They never start an agent themselves.
- Cloud events come to the site. Events at home come from Boris.
- On Vercel's free plan a schedule can be up to 15 minutes late. Boris takes the ones that need an exact time.

### Claude on Boris

- It runs as its own user, without `sudo`.

### Memory

- **Rules** are read every time, so they stay short. Only Mike changes them.
- **Recalled** notes are written by agents, looked up when needed, and fade when nobody uses them. One can become a rule if Mike approves.

### Artifacts

- Files go to Cloudflare R2, which has a free amount and doesn't charge for downloads.
- They're deleted after 30 days unless someone keeps them.

### Identities for the CLI

- Today whatever runs the CLI on a signed-in machine counts as Mike, an agent included, and may use every tool without asking. Mike decided on December 24, 2026 to leave it that way for now.
- Later, the CLI tells apart who calls it, agents from people. An agent on a machine then has permissions of its own, as one that connects over MCP has today: off, read, ask and allow.
- Until then, Activity is where Mike sees what was done through the CLI, and from which machine. It can't say who did it there.
- Nothing starts before Mike says so.

## Small things that fit in along the way

- Pause every agent with one button.
- Undo, where the service can.
- Finer rules, such as "may write, but only in this repo".
- Hand a secret to an agent's machine without showing it to the agent.
- Let an agent make a Cloudflare service token, whose secret Cloudflare shows only once:
  - The agent gets the token's name, its ID and the day it ends. The secret is saved encrypted. If that fails, the new token is deleted again.
  - Mike sees the secret once, on the approval's page. After that, or after 24 hours, it's deleted. It takes a new table and a change to that page.
- Skills that every agent shares.

## Later

- An iPhone app, to approve from the lock screen.

## To decide when we get there

- **Plans.** `home` has `docs/plans/`, where a plan is "a change that makes a spec true". That's what an epic is here. Does the plan stay a file that the epic links to, or does the epic replace it?
- **The Hermes board on Boris.** In August 2026 it already had claims, tries and a dispatcher (`docs/specs/003-WORK-TRACKING.md` in `home`). Does Tasks replace it, use it, or leave it alone?
