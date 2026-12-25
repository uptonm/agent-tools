# Tasks

**Not built yet:** all of it runs only against pretend workers, a fake Linear and a fake GitHub. Nobody has tried it with T3 Code, and it isn't live. Also not built: a worker's own sign-in, so until then only a machine can report for a run. See [what isn't built](#what-isnt-built).

The queue gives out the work. Agents don't take it themselves. The work is issues in Linear, in the projects you picked, and a worker does one task on a machine of yours: see [Starting work](starting-work.md).

## What you open it for

- **The first line answers "does anything need me?"** Then how many workers are busy, how many tasks are in line, and how many wait for a merge.
- **Workers,** each with Stop.
- **Each plan with its tasks,** in the order in which they start, and where each one stands.
- **What you set:** how many workers run at once (2 to begin with), the models in the order in which they're tried, and the projects with the repo of each.
- There's no number on Tasks in the menu, and no columns.

## What may start

The queue may take an issue when all of this is true:

1. It's in a project that you picked. No label replaces that.
2. Its state is of the kind "unstarted", nobody is assigned, and no open issue blocks it.
3. It doesn't have the label `Idea`.
4. Your yes stands for the text that it has now.

Priority first, then the number, smallest first. No other label counts.

## Your yes

- **A plan is a project that you picked.** An agent asks you to start it, or you press the button under it. It reaches you in Approvals as "Start this plan?", with a notification.
- **It shows every task's exact text,** and how many workers run at once. One yes is for all of them.
- **Your yes counts for the exact text:** the issue's title, its text and its project. A task starts only while Linear still has exactly that. Anything else waits for a new yes, whoever changed it, you included.
- **The worker gets the very text that was compared.** Nothing is read a second time.
- When a text changes while the plan waits, your press doesn't count for the new one. You see it again.
- No agent can answer it. An agent that asks twice for the same plan makes one request.
- What comes later waits for a new yes, unless a worker of that plan added it.

What this costs: each of your own edits in Linear needs a new yes, and the page can't say who wrote a text.

## Runs

A run is one try of one worker at one task. It works, waits for you, waits for its merge, is done, has failed or was stopped.

- **Done means merged.** A report with a pull request doesn't complete the issue: the queue looks whether it's merged. The pull request has to be in the plan's repo, or the report is refused. Closed without a merge is a failed try. While GitHub can't say, it waits. A task without a pull request is done with its report.
- **A worker that waits for you or for its merge frees its place.** What it blocks stays blocked.
- **One more try by itself, then it's yours.** "Try again" gives it two new tries. "Leave it" takes your yes away.
- **The next worker gets what the last try left:** its pull request, its last report, and its question with your answer. That comes after the task's own text, and is marked as not part of the task.
- **A worker asks you through the queue.** Its question waits in Approvals, your answer is your own sentence, and it only goes to the run that asked. A worker that ends without a report waits for you the same way. Neither is a failed try.
- **Stopped is no failed try,** by you here or where it runs. A worker that's gone there counts as stopped. The task then only starts again with a new yes.
- **When a model is out of usage, the next one in your order takes over.** When all are out, the queue goes on at the first reset, or in an hour when nobody says when that is.
- **Silence only sends you a notification:** once, after an hour of the same last message. A worker that asks where it runs sends one too. Nothing gets stopped.
- **"The queue runs low" is a plain notification** that opens Tasks: once, when a worker's place stays free and nothing can start, until the queue has been filled again.
- No notification says that something is finished.
- **While your agents are paused, nothing starts,** and no answer is written to a worker. Pause and the number of workers are checked right before each start.
- A worker that you answered goes on at once, also when that's one more than your number for a while.
- The queue looks when a worker reports and when you answer, and every 15 minutes.

## What an agent can do

| Tool | Who | What |
| --- | --- | --- |
| `tasks_list_tasks` | Any agent with Reads | The plans with their tasks and where each stands |
| `tasks_ask_to_start` | Any agent with Writes | Puts a plan in front of you |
| `tasks_report` | Only a worker | Done, failed, or a question |
| `tasks_add_task` | Only a worker | A task in the plan of its own run |

- **A worker adds a task only to the plan of its own run.** It starts by itself, with the text that Linear says it has. When Linear's answer gets lost, the task waits for your yes.
- **A run's ID is the queue's own.** It's in the worker's text, and no tool shows one. What T3 Code calls a run never leaves the queue: not to an agent, a page or an address.
- What a worker writes is never your yes, and is shown as somebody else's words.

## What lives where

| What | Kept in |
| --- | --- |
| A task's text, state, order and what blocks it | Linear |
| Your yes: the issue, which text, when, the plan, and the run that added it | Agent Tools |
| Each run: the text you said yes to, its pull request, its last report or question | Agent Tools |
| What you set for the queue | Agent Tools |

- An issue is started while a worker has it, unstarted again after a try that failed or was stopped, and completed when it's done.
- When Linear can't be reached, nothing starts. Workers go on.
- T3 Code only runs workers. The queue, the runs and your answers are ours, so it can be replaced.

## What isn't built

- **A worker's own sign-in.** Until then, only a call from a machine may name a run. From an agent it's refused. After it, the queue saves which agent a run was given to, and takes a run's ID only from that agent. Two workers of the same agent could then mix up their plans. They have the same permissions, so nobody gets more than it has itself.
- **A real try with T3 Code.** T3 Code isn't in the list of connectors yet.
- Events and schedules that add tasks, and agents' own tools to start a worker. The queue builds those.
- Muse and ChatGPT get no tasks from the queue.

## What was different before

The first version let agents take tasks. All of this is gone:

- Agents claiming a task, one at a time, and the match between what a task needs and what an agent may do.
- A claim that ran out after 30 minutes of silence, and 24 hours of waiting for another agent.
- The note of which agent wrote a task, and "Suggested by agents" on the page. Your yes to the exact text does that now.
- A "done when" line, "Not done", lineage, and links that a worker puts on an issue. Done means merged now.
- Gates as tasks, the gate at the start and the end of every epic, and "grown by half".
- The number on Tasks in the menu, and one line for each epic.
- A second tab for schedules and triggers.
