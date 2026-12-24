# Tasks

Tasks is where your agents find work, and where you see whether the work as a whole moves. The work itself is kept in Linear.

## What you open it for

Not to follow along. What needs a yes or no from you is in Approvals.

- **The first line answers "does anything need me?"** "Nothing waits for you", or how many gates do.
- **Then one line for each epic:** how far it is, and one word, such as Moving or Waits for you.
- **The number on Tasks counts work that can't move on its own:** a task that no agent may take, or tasks that wait for each other.
- **There are no columns.** They give every task the same weight.

## What lives where

| What | Kept in | Who wins |
| --- | --- | --- |
| A task's words, epic, parts, order and state, what it came from and what it made | Linear | Linear. Agent Tools keeps no copy |
| Who holds a task, what it needs, every try | Agent Tools | Linear has no place for these, so nothing can disagree |
| Gates | Agent Tools | Agent Tools. Linear shows a gate as an issue. Closing it there does nothing |

- An epic is a project, a task is an issue, a part is a sub-issue.
- **Ready** is what Linear calls unstarted. Agents never see your backlog.
- What you change in Linear counts at once. An agent that held the task is told at its next call.
- A task with a person on it in Linear is left alone.
- When Linear can't be reached, agents keep what they hold, and nobody takes, finishes or adds a task.

## Who may take a task

- **Tasks is one more line in an agent's levels.** Off: no board. Look: it sees work. Ask: each claim waits for you in Approvals. Allow: it takes work itself.
- **A task says what it needs** as connectors and levels, such as "GitHub at Ask or more".
- **A task can be for one agent by name.**
- **An agent sees only tasks it could take.** A task about your mail can hold what your mail holds.
- **Needs steer, levels protect.** Wrong needs cost one try: an agent that lacks access says what was missing, and the task needs that from then on.
- **"Nobody can take it" is never silent.** The page says how many agents could.

## Claims and tries

- An agent claims a task before it starts. One claim wins.
- **A claim runs out after 30 minutes of silence.** Saying where it is keeps the claim, and you see that line under Working.
- It also ends when the agent is disconnected or its levels fall below the needs.
- **A task that waits for your answer to a question keeps its claim.** The 30 minutes start again when you answer.
- Each claim is one try (a run). It ends as done, failed, given back or gone quiet. Its notes stay for the next agent.
- **After three tries that didn't end in done, the task stops** and asks you in Approvals: try again, or drop it.

## Done

- Every task has a "done when" line. Left out, it's the title.
- **The agent that holds a task says it's done, and has to show what it made.**
- **You say done only at gates.** Every epic ends with one, "Is it true now?", which shows the spec next to what each task made.
- **"Not done" opens a task again.** You can say it any time, and an agent can about a task that its own builds on. It counts as a failed try, so nothing goes round more than three times.

## Lineage

- **Came from:** one thing, set when the task is made and never changed: you, a schedule or trigger, an epic's plan, a spec change or another task. So a task can't lead back to itself.
- **Made:** pull requests, files, parts and follow-up tasks. Something new here is progress. Saying where it is isn't.
- **Tries:** who, how long, and how each ended.
- "Comes after" is separate. A circle there is refused. One made by hand in Linear is shown, and neither task is offered.

## Gates

- A gate is a task that only you can do, and you do it in Approvals. What's behind it doesn't start.
- **It doesn't run out.**
- "Not yet" takes your words and opens the task you name again.
- An agent can add a gate anywhere. No tool passes or removes one, over MCP or the CLI, and no message does.
- A gate holds work back. It takes no access away.

## Epics

- An epic links to the part of the spec it makes true. A one-off job needs no epic.
- **Every epic starts with a gate,** "Approve the plan", whoever wrote the plan.
- Inside an approved epic, agents add tasks freely. **If it grows by more than half since your last gate, it stops at a new one.**
- Outside an epic, a task from an agent is a suggestion. It waits in your backlog and calls nobody.
- You can stop an epic. Then nothing in it is offered.

## Not decided yet

These three differ from [starting-work](../starting-work/spec.md). They're in [questions.md](questions.md).

- How many tasks one agent may hold at once. There one, in these pictures more.
- How many failed tries before you're asked. Here three, there one.
- Whether a task that an agent adds to an approved epic starts without you. Here yes, there no.
