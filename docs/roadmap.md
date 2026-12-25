# What comes next

The aim, in Mike's words: "a system that constantly is running workers to get through a queue of work, so it's constantly using my usage." [What he decided](decisions.md) has the reasons, [the specs](specs/) say how each part works, and [the structure](structure.md) says who builds what.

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
  Events -- "a time or an alert adds a task" --> Queue
  Identity -- "signs in as itself" --> T3
  Memory -- "what to know" --> T3
  Skills -- "how to do it" --> T3
  T3 -- "hands over files" --> Artifacts
  T3 -- "pull request" --> Review[Review Gate]
  Review -- "problems" --> T3
  Review -- "risky" --> Approvals
  Review -- "clean" --> Runners
  Runners -- "build failed" --> Events
```

## The order

**Notify is live** since December 24, 2026: a notification when an approval waits.

|     | Part                                       | What Mike can do then                                                           | Spec                                                                 |
| --- | ------------------------------------------ | ------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| 1   | **Messages** to him                        | Gets tasks and questions from agents, and answers with a tap                    | [messages](specs/messages.md)                                        |
| 2   | **Wake,** only the try                     | Nothing new yet. It shows whether Claude Code goes on by itself                 | [messages](specs/messages.md)                                        |
| 3   | **Specs,** and a thin **Queue**            | Approves plans, and sees all work in one place                                  | [specs](specs/specs-and-artifacts.md), [tasks](specs/tasks.md)       |
| 4   | **The first full loop,** with a press      | Starts all tasks of a plan. A second model reads each change before it's merged | [starting work](specs/starting-work.md)                              |
| 5   | **Morning brief**                          | Reads what matters today, and what got merged or failed at night                | Not written yet                                                      |
| 6   | **Identity**                               | Agents on his machines stop counting as him                                     | [CLI identities](specs/cli-identities.md)                            |
| 7   | **Messages** between agents, with advisors | Gets fewer questions, and can use simpler models for the work                   | [messages](specs/messages.md)                                        |
| 8   | Security audit, then the queue by itself   | Approves plans, and the work goes on day and night without a press              | [tasks](specs/tasks.md)                                              |
| 9   | **Events**                                 | A time, an alert or a webhook makes a task                                      | [starting work](specs/starting-work.md)                              |
| 10  | **Skills**, **Memory**, **Artifacts**      | Agents share how-tos, remember, and hand over files                             | [memory](specs/memory.md), [artifacts](specs/specs-and-artifacts.md) |

- **After 4, Mike tries the whole loop on a small, real plan** and says what's off. That may change everything below it.
- **A merge that breaks the site gets taken back by itself,** from 4 on. That and the second model are the simplest piece of the Review Gate. The rest of it waits until they aren't enough.
- **Runners** for builds are done as far as they can be and stay off, until he decides about a GitHub organization.
- **Not proven yet:** starting a T3 thread from outside, and waking a Claude chat with an answer. Each is tried before anything is built on it.

## Later

- **iOS App,** to answer from the lock screen.
- **Monorepo:** all of Mike's repos in one.
- **Claude on Boris** as a worker of its own, without `sudo`, for what the connectors can't reach.

## Small things that fit in along the way

- Pause every agent with one button.
- Undo, where the service can.
- Finer rules, such as "may write, but only in this repo".
- Hand a secret to an agent's machine without showing it to the agent.
- Let an agent make a Cloudflare service token, whose secret Cloudflare shows only once:
  - The agent gets the token's name, its ID and the day it ends. The secret is saved encrypted. If that fails, the new token is deleted again.
  - Mike sees the secret once, on the approval's page. After that, or after 24 hours, it's deleted. It takes a new table and a change to that page.
- Skills that every agent shares.

## To decide when we get there

- **Plans.** `home` has `docs/plans/`, where a plan is "a change that makes a spec true". That's what an epic is here. Does the plan stay a file that the epic links to, or does the epic replace it?
- **The Hermes board on Boris.** In August 2026 it already had claims, tries and a dispatcher (`docs/specs/003-WORK-TRACKING.md` in `home`). Does Tasks replace it, use it, or leave it alone?
