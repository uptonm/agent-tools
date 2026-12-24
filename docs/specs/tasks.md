# Tasks

Tasks is where your agents find work, and where you see whether the work as a whole moves. The work itself is kept in Linear. Tasks replaces the board on Boris from August, and nothing moves over.

## What you open it for

Not to follow along. Everything that waits for you is in Approvals.

- **The first line answers "does anything need me?"** "Nothing waits for you", or how many things do.
- **Then one line for each epic:** how far it is, and one word, such as Moving or Waits for you.
- **The number on Tasks counts work that can't move on its own:** a task that no agent may take, or tasks that wait for each other.
- **There are no columns.** They give every task the same weight.
- A second tab has the schedules and triggers that make tasks. See [Starting work](starting-work.md).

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

- **Tasks is one more row on an agent's page,** with Reads and Writes like a connector. With Reads, it sees work. With Writes, it takes a task, says how it goes and adds others.
- **Want to say yes to each claim?** Leave Writes on Allow, and set the one tool "Take a task" to Ask. The claim then waits for you in Approvals, and what comes after it doesn't.
- **A task says what it needs to read and to write,** such as "writes in GitHub, reads in Vercel". An agent could take it if none of these is Off for it. Ask is enough: the agent can start, and its requests wait for you as always.
- **A task can be for one agent by name.**
- **An agent sees only tasks it could take.** A task about your mail can hold what your mail holds.
- **Needs steer, permissions protect.** Wrong needs cost one try: an agent that lacks access says what was missing, and the task needs that from then on. That can be a single tool, such as one you turned off by itself.
- **"Nobody can take it" is never silent.** The page says how many agents could.

## Claims and tries

- An agent claims a task before it starts. One claim wins.
- **An agent holds one task at a time.** The page names that task next to the agent.
- **You can press Start on a task.** That's a claim you make for an agent.
- What an agent takes by itself counts toward its daily limit in [Starting work](starting-work.md). What you start doesn't.
- **A claim runs out after 30 minutes of silence.** Saying where it is keeps the claim, and you see that line under Working.
- It also ends when the run is stopped, the agent is disconnected, or it may no longer do what the task needs.
- A task that waits for your answer to a question keeps its claim. The 30 minutes start again when you answer.
- Each claim is one try, and a try is a run. It ends as done, failed, given back or gone quiet. Its report stays for the next agent.
- **A task gets two tries, the second by a different agent if there is one.** After that it's yours. It waits in Approvals, where you say try again or drop it.

## Done

- Every task has a "done when" line. Left out, it's the title.
- **The agent that holds a task says it's done, and has to show what it made.**
- **You say done only at gates.** Every epic ends with one, "Is it true now?", which shows the spec next to what each task made.
- **"Not done" opens a task again.** You can say it any time, and an agent can about a task that its own builds on. It counts as a failed try.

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
- **The epic's text is the plan.** New work gets no plan file in a repo.
- **Every epic starts with a gate,** "Approve the plan", whoever wrote the plan.
- **Inside an epic whose plan you approved, agents add tasks, and those may start.** If it grows by more than half since your last gate, it stops at a new one.
- Outside of such an epic, a task from an agent waits under "Suggested by agents" until you say yes.
- You can stop an epic. Then nothing in it is offered.

## What it needs first

- Approvals that can hold what has no clock, for gates.
- Specs, for an epic's link to a heading. See [Specs and Artifacts](specs-and-artifacts.md).
- The board on Boris is switched off on the day Claude on Boris takes work from Tasks.

## Not decided yet

- Whether what a task made stays past its 30 days while its epic is open. See [Specs and Artifacts](specs-and-artifacts.md).
