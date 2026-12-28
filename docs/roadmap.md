# What comes next

The aim, in Mike's words: "a system that constantly is running workers to get through a queue of work, so it's constantly using my usage." And what that's for: "The whole goal is to give the runners on Boris as many tools as possible to reduce most need for my involvement in building things." So a part is worth it when it takes away a reason to come to him: see [what workers need](research/what-workers-need.md). [What he decided](decisions.md) has the reasons, [the specs](specs/) say how each part works, and [the structure](structure.md) says who builds what.

## How the parts fit

The thick lines are the main loop: a plan becomes work, work asks Mike, and his answer becomes work again.

```mermaid
flowchart LR
  Specs == "his yes makes tasks of it" ==> Queue
  Queue == "gives out the next ready task" ==> T3[T3 Bridge]
  T3 == "needs a yes" ==> Approvals
  T3 == "needs an answer" ==> Messages
  Approvals == "waits for him" ==> Notify
  Messages == "waits for him" ==> Notify
  Notify == "buzz" ==> Mike
  Mike == "yes, no or answer" ==> Events
  Events == "the answer is in" ==> Wake
  Wake == "same worker goes on" ==> T3
  Wake == "or a new one takes over" ==> Queue
  T3 -- "ended or stuck" --> Events
  Events -- "a time or an alert starts a run, which can open tasks" --> Queue
  Identity -- "signs in as itself" --> T3
  Memory -- "looked up when needed" --> T3
  Skills["Rules and skills"] -- "added to each run" --> T3
  T3 -- "hands over files" --> Artifacts
  T3 -- "pull request" --> Review[Review Gate]
  Review -- "problems" --> T3
  Review -- "risky" --> Approvals
  Review -- "clean" --> Runners
  Runners -- "build failed" --> Events
```

## The order

The queue builds most of this. So the question for each part is: does the queue need it to build the rest? Only then it's built by hand.

**Notify is live** since December 24, 2026: a notification when an approval waits. **Messages to him** are live since December 25.

### By hand, in this order

|     | Part                                             | What Mike can do then                                                                                                                                   | Spec                                                           |
| --- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 1   | **Messages** to him                              | Gets tasks and questions from agents, and answers with a tap                                                                                            | [messages](specs/messages.md)                                  |
| 2   | The thin **Queue,** and **Specs**                | Approves plans, and sees all work in one place                                                                                                          | [tasks](specs/tasks.md), [specs](specs/specs-and-artifacts.md) |
| 3   | A real try with T3 Code: **worked**              | Connects T3 Code on the site                                                                                                                            | [starting work](specs/starting-work.md)                        |
| 4   | The first full loop: **worked** in a test repo   | Starts a small, real plan. A second model reads each change, and a merge that breaks the site gets taken back                                           | [starting work](specs/starting-work.md)                        |
| 4b  | **Which repos** Agent Tools may reach: **built** | Switches each repo on or off on GitHub's page. What's off can't be reached                                                                              | [the decision](decisions.md#december-25-2026)                  |
| 5   | **Identity,** and a security check: **built**    | Gives an agent on a machine a sign-in of its own, so Off holds there too. Guards T3 Code's machine with one press, and then nothing there counts as him | [CLI identities](specs/cli-identities.md)                      |
| 6   | The queue runs without him watching              | Says yes to a plan, and only hears when something needs him. There's nothing to build for it: it takes 5                                                | [tasks](specs/tasks.md)                                        |

**In between: a tool for everything that a service's API can do,** for every connector. All of the new ones start Off for every agent, and only an agent can use them, over MCP or with a sign-in of its own on a machine, because Off doesn't hold for a sign-in that counts as him. So Graphite and text to speech, which run only there, get theirs after 5. First comes the ground that all of them share. The connectors are built on it in parallel, and each one rebases onto the ground when that lands. [A list for each connector](research/README.md) says what's there and what's missing.

After 4, Mike says what's off. That may change everything below it. After 6, nobody builds by hand any more.

### Through the queue

Linear has the list and the order. First these four, one after the other, each once Mike has said yes to its spec:

1. **[Rules and skills](specs/rules-and-skills.md),** which are added to the text of every run. Built.
2. **[Runs](specs/events.md)** on a schedule or an event. A run can open tasks. Security triage is the first one.
3. **[Memory](specs/memory.md),** which agents look up when they need it, and never get handed.
4. **[Artifacts](specs/specs-and-artifacts.md):** HTML and Markdown files that agents make, in the repo. Drawing Mermaid in Specs comes first.

[The decisions](decisions.md#december-25-2026) say what each of them is. In between comes what's clear without a design, or what has a date:

- **Saving an agent's change to a spec at once,** on Allow, with "Put it back". See [specs](specs/specs-and-artifacts.md).
- **What's on the list for January,** as far as it's clear.

**An issue is ready for the queue when** its spec is agreed with Mike, it says how to tell that it's done, and one worker can finish it in one pull request.

**Runners** for builds are done as far as they can be and stay off, until he decides about a GitHub organization. The queue doesn't have to wait for them: the 3,000 minutes a month that come with GitHub Pro are about 70 pull requests, and after that updates [go live from our own machine](../README.md#when-githubs-minutes-are-used-up). Once the queue runs a lot, they're the better answer, because tests then get a machine of their own.

**Not proven yet:** waking a Claude chat with an answer.

## Ideas

Not ready to be built, and the queue never starts one. An idea becomes work when Mike has talked it through, the spec says it, and he said yes. Some have a spec already. It's a plan from before the queue, and he hasn't agreed to what's left of it.

- **Tools for agents to start a worker and write to it.**
- **Finer rules,** such as "may write, but only in this repo".
- **Hand a secret to an agent's machine** without showing it to the agent.
- **Let an agent make a Cloudflare service token,** whose secret Cloudflare shows only once:
  - The agent gets the token's name, its ID and the day it ends. The secret is saved encrypted. If that fails, the new token is deleted again.
  - Mike sees the secret once, on the approval's page. After that, or after 24 hours, it's deleted. It takes a new table and a change to that page.
- **[A connector for Clerk](specs/clerk.md),** in two steps: Development first, and Production only once Agent Tools refuses a sign-in that somebody else made in his name, and the CLI has identities. Clerk's key can sign in as any user, and Mike's sign-in there is what protects all approvals. The draft waits for his yes.
- **Workers in several tiers.** Everyday workers do everyday things, and what's as strong as root is split over several identities, each strong in one narrow thing. Access follows the task: it says what it needs, Mike sees that with its text, and it ends with the run. That's a direction for later. Workers' own sign-ins, in step 5, must not be in its way.
- **A design tool on Boris,** so that agents design with our own kit: [OpenDesign](research/open-design.md), as it is and without a fork.
- **A computer of their own for workers,** for what has no API: [computer use](research/computer-use.md), after the security check of T3 Code's machine.

**Parked.** Mike talked these through and doesn't miss them. [The decisions](decisions.md#december-25-2026) say why.

- **Wake:** a chat hears his answer by itself. A worker doesn't need it, because the queue writes to it.
- **Messages between agents, with advisors.** The decision says when to look at it again.
- **iOS App,** to answer from the lock screen.
- **Undo,** where the service can.
- **Monorepo:** all of Mike's repos in one.
- **Claude on Boris** as a worker of its own. T3 Code does that.

## To decide when we get there

- **Plans.** `home` has `docs/plans/`, where a plan is "a change that makes a spec true". For the queue, a plan is a project in Linear that he picked. Does the file stay, with the project linking to it, or does the project replace it?
- **The Hermes board on Boris.** In August 2026 it already had claims, tries and a dispatcher (`docs/specs/003-WORK-TRACKING.md` in `home`). Does Tasks replace it, use it, or leave it alone?
