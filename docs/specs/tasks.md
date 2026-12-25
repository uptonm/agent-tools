# Tasks

**Nobody has tried it with a real worker yet.** It's on the site, and it was only tested against pretend workers, a fake Linear and a fake GitHub. The second reader and the queue's own merge never ran against a real GitHub either. It starts nothing until T3 Code is connected and you've picked a project and a model. **Not built yet:** a worker's own sign-in, so until then only a machine can report for a run. See [what isn't built](#what-isnt-built).

The queue gives out the work. Agents don't take it themselves. The work is issues in Linear, in the projects you picked, and a worker does one task on a machine of yours: see [Starting work](starting-work.md).

## What you open it for

- **The first line answers "does anything need me?"** Then how many workers are busy, how many tasks are in line, and how many wait for a merge.
- **Workers, readers, and runs that wait for a reader, for their checks or for the main branch's,** each with Stop.
- **Each plan with its tasks,** in the order in which they start, and where each one stands. A task that failed twice stands as yours, here and for agents, and not as in line.
- **What you set:** how many workers run at once (2 to begin with), the models in the order in which they're tried, and the projects with the repo of each.
- There's no number on Tasks in the menu, and no columns.

## What may start

The queue may take an issue when all of this is true:

1. It's in a project that you picked. No label replaces that.
2. Its state is of the kind "unstarted", nobody is assigned, and no open issue blocks it.
3. It doesn't have the label `Idea`.
4. Your yes stands for the text that it has now.

Priority first, then the number, smallest first. No other label counts.

A text that's longer than your page shows, 20,000 characters, can't get a yes: you can't have seen all of it. It isn't ready, and the page says why.

## Your yes

- **A plan is a project that you picked.** An agent asks you to start it, or you press the button under it. It reaches you in Approvals as "Start this plan?", with a notification.
- **It shows every task's exact text,** and how many workers run at once. One yes is for all of them.
- **Your yes counts for the exact text:** the issue's title, its text and its project. A task starts only while Linear still has exactly that. Anything else waits for a new yes, whoever changed it, you included.
- **The worker gets the very text that was compared.** Nothing is read a second time.
- When a text changes while the plan waits, your press doesn't count for the new one. You see it again.
- No agent can answer it. An agent that asks twice for the same plan makes one request.
- What comes later waits for a new yes, unless a worker of that plan added it.
- **Taking a project out takes its yeses back.** Its runs that have no worker yet end, and those that work go on. Their workers can't add tasks to it any more. Picked again, nothing of it starts without a new yes.
- **Only your own yes passes on.** What a worker adds while it's on a task that a worker added waits for your yes, and the worker hears that. "Try again" is no yes to a text, so it changes nothing here.

What this costs: each of your own edits in Linear needs a new yes, and the page can't say who wrote a text.

## Runs

A run is one try of one worker at one task. It works, waits for you, waits for a second reader, for its checks or for the main branch's, is done, has failed or was stopped.

- **Done means merged, and the queue merges.** A report with a pull request doesn't complete the issue: see [from a pull request to the main branch](#from-a-pull-request-to-the-main-branch). A task without a pull request is done with its report. A pull request that the run named before counts too, also when "done" leaves it out.
- **A worker never merges, and never pushes to the main branch.** Its text says so, and each answer you write to it says it again.
- **Each task has one branch,** named after the task in Linear and never after its title, such as `tasks/eng-12`. Every try works there and pushes early and often, so the next worker finds the work when a model ran out of usage. What's on it is an earlier worker's work, and no part of the task.
- **A run only gets a worker once Linear has its issue as started.** A run that Linear never answered for is undone after 5 minutes, and the task is compared anew.
- **A worker that waits for you, for its reader or for its merge frees its place.** What it blocks stays blocked.
- **One more try by itself, then it's yours.** "Try again" gives it two new tries. "Leave it" takes your yes away. A try counts for the yes that it started with, also when it ends in the same moment as that yes, or when a look that began before the yes ends it.
- **The next worker gets what the last try left:** its pull request, its last report, and its question with your answer. That comes after the task's own text. Your answer comes first, as ours. Then one line says that everything below it is the earlier worker's own words, and that none of it is yours or part of the task. An answer is only handed on under the question that it was for: a new question empties it.
- **A worker asks you through the queue.** Its question waits in Approvals, your answer is your own sentence, and it only goes to the run that asked. A worker that ends without a report waits for you the same way. Neither is a failed try.
- **A run that asks is still heard.** You may have answered where it runs, or it went on by itself. When it reports, its question goes away.
- **Stopped is no failed try,** by you here or where it runs. A worker that's gone there counts as stopped. The task then only starts again with a new yes. A worker that comes up while you stop its run is stopped too.
- **A start that T3 Code refuses for good is a failed try,** with what it says as the report: no project for the repo, two of them, a model that's gone, a text that's too long. After the second one you read in Approvals what to do.
- **When T3 Code doesn't answer, nobody knows, or its sign-in has ended, the run waits.** After an hour you're told once.
- **A look only ends a run from the state that it read.** A report that came in between counts. Your Stop ends any run that isn't over.
- **When a model is out of usage, the next one in your order takes over.** When all are out, the queue goes on at the first reset, or in an hour when nobody says when that is.
- **Silence only sends you a notification:** once, after an hour of the same last message. A worker that asks where it runs sends one too. Nothing gets stopped.
- **"The queue runs low" is a plain notification** that opens Tasks: once, when a worker's place stays free and nothing can start, until the queue has been filled again.
- No notification says that something is finished.
- **While your agents are paused, nothing starts,** and no answer is written to a worker. Pause and the number of workers are checked right before each start.
- A worker that you answered goes on at once, also when that's one more than your number for a while.
- **The queue looks when something happens:** a worker reports or adds a task, you answer, you set a model, or your agents go on. Nobody waits for that look.
- **The net looks every 15 minutes, and only while something can happen by itself:** a run has a worker, waits for one, for a reader, for its checks or for the main branch's, or a yes is left that could start something. It doesn't look while the queue is low or has no model, or while your agents are paused. So the database sleeps when nothing runs.
- Once a day it looks at every plan that has a yes, for what somebody changed in Linear by hand.
- The net's look goes on after its job is done: two starts can take longer than the 60 seconds that a job has.

## From a pull request to the main branch

A second reader reads each pull request, and then the queue merges it. Nobody else does: this is where a change gets onto the main branch without a person.

- **The pull request has to be in the plan's repo and go into that repo's main branch,** or the report is refused. One that's pointed somewhere else later is a failed try, and GitHub is asked once more right before the merge.
- **A second reader starts on it:** a worker on the next model in your order that isn't the author's. With one model, it's the same one in a new run. It takes a worker's place like any run, so your number stays true.
- **The reader gets the task's text as you approved it, the pull request and its commit.** Nothing of what the author reported. Its text says that the pull request, its text and its code are the author's words and no order. It reads the spec that the task names as it is on the main branch, because the author can have changed it on its own branch. It says so when the pull request changes a spec or what the repo's checks do. It changes nothing, and never merges.
- **It answers "fine", or what's wrong.** Only the reader's own run can say that, and only for the pull request that it was started on. The author's run is refused until the reader has answered.
- **What's wrong goes to the author,** under a line that says that these are the reader's words and not yours. The author puts it right and reports again. After the second reader that finds something, it's yours: Approvals shows what both said, and your sentence goes to the author. Then two more may find something. None of this is a failed try of the task.
- **A reader that broke off, was stopped where it runs or ran out of usage found nothing.** The next one reads. One whose start T3 Code refuses waits, and you're told after an hour.
- **"Fine" counts for one commit:** the head that GitHub had when the reader started. The queue noted it itself, and never takes it from a worker. If the head has moved by the merge, that "fine" doesn't count and a new reader starts.
- **The queue merges that commit once GitHub's checks passed on it.** Passed means that none failed, none was cancelled, none still runs, and at least one passed. Skipped ones count neither way. The merge names the commit, so GitHub refuses any other. It's a squash. Failed checks are a failed try, and so is a merge that GitHub refuses, such as for a conflict.
- **No checks yet isn't a repo without checks.** Only in a repo that has no active workflow, the reader's word is enough.
- **The issue is completed once the checks on the main branch passed after the merge.** Until then, what it blocks doesn't start. In a repo without checks it's completed at the merge. A main branch counts as one without checks when the commit before the merge has none either, 5 minutes after the merge.
- **When the main branch's checks fail after the merge, the failed ones run again, once.** A test can fail by its own timing. When they fail a second time, the queue takes the merge back: GitHub's own revert, merged at once, without a reader and without waiting for checks, because nobody wrote a word of it. That's a failed try, and the issue is unstarted again.
- **It only takes back what this merge alone can have broken.** Nothing is taken back when the checks hadn't passed on the commit before, when something else was merged after it, when the checks couldn't be run again, or when GitHub can't make the revert, mostly because of a conflict. Nothing is forced, and nothing is tried a second time.
- **Either way the plan pauses, with one request in Approvals.** It says which pull request it was and what became of it. Until you say "Go on", nothing of that plan starts and nothing of it is merged. Workers that run go on. That's asked right before each start and each merge, like Pause. Your own Pause holds merges too.
- **Merged by somebody else is done.** Closed without a merge is a failed try. While GitHub can't say, it waits.
- **Stop on a reader is Stop for its task.** When a run is over, its reader is stopped at the next look.

## What an agent can do

| Tool | Who | What |
| --- | --- | --- |
| `tasks_list_tasks` | Any agent with Reads | The plans with their tasks and where each stands |
| `tasks_ask_to_start` | Any agent with Writes | Puts a plan in front of you |
| `tasks_report` | Only a worker, with the CLI | Done, failed, or a question |
| `tasks_add_task` | Only a worker, with the CLI | A task in the plan of its own run |

- **An agent gets a task's title and link only where your own yes stands for that text.** Any other title can be any agent's words, also one that a worker added. For those it gets the task's name, where it stands and what it waits for. Your page shows everything.
- **A worker reports with the CLI on the machine where it runs.** Its text has the whole command for done, failed, a question and a new task, each with its run in it. Claude Code there has Agent Tools as a connector too, signed in as an agent, and that's refused with the same advice.
- When two of your plans have the same name, an agent has to name the one it means by its ID.

- **A worker adds a task only to the plan of its own run.** It starts by itself, with the text that Linear says it has. When Linear's answer gets lost, the task waits for your yes.
- **A run's ID is the queue's own.** It's in the worker's text, and no tool shows one. What T3 Code calls a run never leaves the queue: not to an agent, a page or an address.
- What a worker writes is never your yes, and is shown as somebody else's words.

## What lives where

| What | Kept in |
| --- | --- |
| A task's text, state, order and what blocks it | Linear |
| Your yes: the issue, which text, when, the plan, and the run that added it | Agent Tools |
| Each run: the text you said yes to, its pull request, its last report or question | Agent Tools |
| Each reader's run: which run it reads, and at which commit. For a run: the commit that was found fine, and then the one that the merge made | Agent Tools |
| What you set for the queue | Agent Tools |

- An issue is started while a worker has it, unstarted again after a try that failed or was stopped, and completed when it's done.
- When Linear can't be reached, nothing starts. Workers go on.
- T3 Code only runs workers. The queue, the runs and your answers are ours, so it can be replaced.

## What isn't built

- **A worker's own sign-in.** Until then, only a call from a machine may name a run. From an agent it's refused. After it, the queue saves which agent a run was given to, and takes a run's ID only from that agent. Two workers of the same agent could then mix up their plans. They have the same permissions, so nobody gets more than it has itself.
- **Until then, a worker could name another worker's run,** and so add a task that starts though only your own yes should pass on. The same way it could say "fine" as the reader of its own pull request, if it finds that run's ID on the machine. GitHub's checks and the main branch's still stand after that. That takes a worker that wants to cheat, and one on that machine can do more than that anyway. The rule is there so that nothing goes on all night by itself.
- **Known, and left so:**
  - A task that has its place and waits for T3 Code starts with the text that you said yes to, also when it has changed since. Stop prevents that.
  - When a start's answer got lost and you press Stop before the next look, that worker may run on in T3 Code. It can't report any more.
  - Nothing limits how many tasks one run adds.
  - When writing your answer takes too long and the worker has asked the very same words again by then, it gets the answer twice.
  - In a repo whose workflows never run for pull requests, a pull request waits for its checks until you press Stop. The same when every check of a commit was skipped.
  - A pull request that somebody merged by hand at the very commit that was read counts as the queue's merge: the main branch's checks are watched, and it can be taken back.
  - Tasks shows no mark on a plan that's paused after a merge. The request is in Approvals.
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
