# Starting work

You press **Start** on a task, or a time or an event does it for you, or an agent takes the task itself. An agent works, and its report comes back to the task. What you start yourself has no daily limit. What starts by itself has every limit below.

## Start

- A task has one button, and it names who will do it: **Start with Opus**.
- **Who does what** decides that name. It has three lines, and you can change each one:

| Kind | Which tasks | For example |
| --- | --- | --- |
| Code | Tasks that need GitHub | Opus in T3 Code |
| Home | Tasks that need something at home | Claude on Boris |
| Everything else | Mail, plans, research | Muse |

- The kind comes from what the task needs. See [Tasks](tasks.md).
- **Change**, next to the button, picks someone else for this one task. For T3 Code, you pick the model too.
- An agent does one task at a time. If it's busy, the button says so, and you wait or pick another.
- When a model is out of credits, you wait or pick another. Agent Tools never switches by itself.

## A run

A run is one try of one agent at one task. You see it on the task.

- **While it works:** who, for how long, and one line on what it's doing. You can stop it, or open it in T3 Code.
- **After, its report:** pictures first, then a few sentences, then what came out, such as a pull request. The way there is one press away.
- **If it's not right,** you say what's wrong, and that starts the next run.
- **If it needs you,** it asks, and that waits in Approvals.
- **If it fails, is stopped or goes quiet,** the run ends and says so. The task gets a second try, by a different agent if there is one. After two, it waits for you in Approvals.

## Schedules and triggers

A schedule is a time, a trigger is an event. **Both only make a task.** Each one says what to do, who does it, and whether the task may start right away. That's off until you turn it on. They're a tab on Tasks.

- Agent Tools looks every 15 minutes, with the connectors you already have. So a trigger needs no setup at the other service.
- A schedule can be up to 15 minutes late. A trigger usually sees something within 15 minutes, and within 30 at worst.
- If the trouble is over before anyone starts, the task closes itself.

The first five:

| Trigger | Found through |
| --- | --- |
| A site doesn't deploy | Vercel |
| Checks fail on main | GitHub |
| Something is offline, two looks in a row | Uptime Kuma |
| A machine is in trouble, such as a full disk | Beszel |
| A certificate runs out in 14 days | Uptime Kuma |

When Home Connection is offline, the last three can't look, and the page says so.

## What stops a runaway

These hold for everything that starts without your press: by a schedule, by a trigger, or because an agent took the task itself.

1. **A trigger has one open task at most.** If it happens 37 times, or to 14 devices at once, it's all in that task.
2. **A task that an agent made waits for you,** unless it's in an epic whose plan you approved. Such an epic stops by itself when it has grown by half.
3. **Each agent does one task at a time,** for about an hour. Then it's stopped.
4. **Each agent has a daily limit,** five to begin with. It counts the last 24 hours, so midnight doesn't double it. Being woken for a message counts too. The rest waits.
5. **A task gets two tries.** Then it's yours.

So the worst night costs about five hours of work for each agent. One switch turns all of it off, and then every task waits for you.

Two things these limits can't do: Agent Tools doesn't see the helpers that an agent starts inside T3 Code, and it can't stop Muse, only give it no more tasks.

## Who can be started

| Agent | How | What to know |
| --- | --- | --- |
| **T3 Code** | Agent Tools starts a thread there, with the model you picked | You sign in again every 30 days. The page reminds you |
| **Claude on Boris** | Over Home Connection | Uses the same credits as Claude in T3 Code |
| **Codex** | As a model in T3 Code | Nothing of its own to set up |
| **Muse** | Nobody can start it | It looks for work by itself. The page shows when it last did |

## Claude on Boris

It's for what the connectors at home can't reach, such as logs and backups. It's built last, because an agent in T3 Code can already do most work at home through the connectors.

- One command on Boris sets it up, and one removes it.
- It has its own user without `sudo`, so it can't open your files or change the system. It gets no Docker either, because that's as much as `sudo`.
- It's an agent like the others, with settings of its own. The CLI isn't signed in there, so it never counts as you.
- What needs `sudo` comes back to you as a command to read and run. You press **I ran it, check**, and it looks again.

## What it needs first

- [Tasks](tasks.md). Start is a button on a task, and schedules and triggers only make tasks.
- **Work that starts by itself needs the identities for the CLI first.** Today the CLI on a machine counts as you, so an agent that starts there at night could do everything you can. Until [Who is using the CLI](cli-identities.md) is live on a machine, tasks for T3 Code there wait for your Start.
- Home Connection, for Claude on Boris.

## Later

**Webhooks, so that an event arrives at once (UPT-167).** They come after schedules and triggers work (UPT-166): GitHub first, then Linear and Vercel, and the services at home last.

- **What happened and how Agent Tools heard of it are two things.** A trigger takes an event, and doesn't know whether it came from a look or from a webhook. The same event twice makes one task.
- **Looking stays, as the net under it,** because a webhook can get lost. Where there is one, Agent Tools looks less often.
- **A webhook is only a knock.** Its signature is checked before anything else, and before the database wakes up. Then Agent Tools asks the service itself what's true. An event that no trigger wants never wakes the database.
- **One address and one secret for each service, and nothing for you to set up for a repo or a project.** GitHub sends them through the App that you have. By their docs, [Linear](https://linear.app/developers/webhooks) and [Vercel](https://vercel.com/docs/webhooks#integration-webhooks) do the same through the apps that Agent Tools has there, and Vercel names no paid plan for those. Nobody has tried it yet.

## Left out on purpose

- **Exact times.** They'd need a second clock on Boris.
- **Rules with conditions,** such as "Codex at night". You have the three lines and Change.
- **Limits in dollars.** I found no way for T3 Code to tell Agent Tools what a run costs.
- **Claude in Anthropic's cloud.** It can be started, but I found no way to stop it from outside.
