# Events

**Not built, and only an idea so far.** Mike hasn't said yes to this text. It comes from [what he said on December 25, 2026](../decisions.md#december-25-2026), and it's built once the queue runs by itself.

A time comes or something happens, and an agent looks at it without you. That's a run. When there's something to build, it opens tasks, and [the queue](tasks.md) does those.

| | A run | A task |
| --- | --- | --- |
| **What it is** | A look, such as a security check or a review | Real work on a repo |
| **What starts it** | A time or an event | Your yes to its text, or an issue that the security check itself opened |
| **Where it is** | Only in Agent Tools | In Linear |
| **What comes of it** | A report, and tasks if it needs some | A merged change |

**An event never makes a task itself.** It starts a run, so somebody looks before anybody builds.

## What you set up once

What you set up is a job. A run is one time that it happens. Each job has its own time and settings.

- **When:** a time by your clock, or something that happens. It can be 15 minutes late.
- **What to do,** in your words.
- **Where:** projects that you picked for the queue. Each gets a run of its own, in its repo. For most jobs, the tasks go into that project. The security check puts them in that repo's standing security plan: see below.
- **Whether its tasks start right away.** That's off until you turn it on. The security check is the exception: see below.

Saving it is your yes to every run of it, with exactly that text. You can turn it off, and **Run now** tries it at once.

Your jobs and their runs are on Tasks, below the plans. They get no tab of their own yet.

## The first one: security triage

This job's own settings: weekly, Monday at 3 in the morning, quiet when nothing is found, told once when it fails twice.

1. **You start a standing security plan for each repo,** once, with one press. A plan is a Linear project with exactly one repo, as [Tasks](tasks.md) says, so each repo has its own. It's never finished when it's empty. Later other checks can fill the same plan.
2. **When it's time, a worker starts** in a new copy of the repo and runs `bun audit`. That lists every package in `bun.lock` with a known security problem. It's free and needs no sign-in. `bun audit` alone finds little new in one night. So a new problem can wait up to a week, unless you press **Run now**.
3. **It reads the last run's report,** and what became of the issues from earlier ones. It leaves out what has an open issue, and what you canceled.
4. **It drops what doesn't matter,** such as a problem in a tool that never goes live. The report says why.
5. **It opens issues in that repo's standing security plan,** one for each problem. All that newer versions fix is one issue, because two changes to `bun.lock` get in each other's way. What needs other code is an issue of its own. Each says what could happen in this repo, and it's done when `bun audit` doesn't list it any more. The check only looks and opens issues. It changes no code.
6. **The queue does the rest:** a worker, a second reader, the checks, and an open pull request. **You merge it.** The queue doesn't merge these, as with every task whose text you haven't said yes to. You get a message when one waits for your merge.
7. **When there's nothing new, you hear nothing.**

**Only an issue that the check itself opened starts without your yes.** Agent Tools notes at the creation which run opened it, with the exact text. What anybody else puts into that plan waits for your yes like everywhere. Otherwise each agent that may write to Linear could get something built that way. If the text has changed since the check opened it, it waits for your yes, like any other. Claude's pick.

Until that plan is in the queue, the check can look and report, and opens no issue. Claude's pick.

**Why not GitHub's own alerts:** they can't read `bun.lock`, and most of your active repos have one. On `uptonm.dev` they're on, and not one has come since it moved to Bun in July 2026.

## What holds for every run

- **Pending ([UPT-403](https://linear.app/uptonm/issue/UPT-403)).** At dispatch, check whether the intended machine is [cordoned](starting-work.md#cordon-a-machine). Tasks should record **Skipped, machine cordoned** for that destination and name the other machine if one can take the run. If no eligible machine can take it, skip that occurrence. Try the next scheduled time normally after uncordoning, without replaying missed occurrences. T3 Code's own scheduler is tracked separately in [UPT-404](https://linear.app/uptonm/issue/UPT-404).

- **One run at a time for each job and project.** What comes in the meantime becomes one run after it. So do the times missed while your agents were paused, T3 Code was off, or all models were out of usage.
- **It takes one of your places for workers,** and goes before the tasks that wait. When none is free, it waits.
- **It's told to change no code.** Nothing locks that: T3 Code has no level where a worker can run a check but change nothing. So the queue takes no pull request from a run.
- **What it reads is never your word:** a security notice or a pull request can say anything. That's why its tasks wait for your yes, unless the job is the security check and the issue is one that the check itself opened.
- **Tasks that start right away still aren't merged without you.** You read the text and merge it yourself, as with [any task that a worker adds](tasks.md#from-a-pull-request-to-the-main-branch). The same goes for a pull request from the security plan.
- **Other jobs: their tasks wait for your yes** until you turn that off for the job.
- **Quiet never means broken.** A run that fails gets one more try. Then you're told once, and not again until one has worked. You can always see when each job last ran, and what came of it.

## How to tell that it's done

In the test repo, with one old package that matters and one that doesn't, and with that repo's standing security plan started:

1. The job starts by itself on Monday at 3 in the morning. It opens one issue in that plan, and its report says why it dropped the other package.
2. The queue builds it without a yes to that text, opens a pull request, and you get a message. You merge it, and `bun audit` doesn't list that package any more.
3. The next run opens nothing, and you hear nothing. An issue that you cancel isn't opened again. The plan stays in the queue when it's empty.
4. After a pause over two of its times, there's one run.
5. When all places are taken, it waits, and starts before the next task.
6. An issue that somebody else put into that plan waits for your yes.

## Later, with the same parts

- **Code review:** a pull request starts it, and it ends with a comment there. Not for the queue's own, which have a reader already.
- **Morning brief:** a time starts it, and it needs no repo. It ends with something to read, and a message that asks nothing doesn't exist yet.
- **Broken build:** failed checks on a main branch start it, where the queue isn't watching already.

Agent Tools looks for events every 15 minutes. Webhooks come after that.

## Not decided yet

- **Whether Agent Tools checks by itself first if anything is new,** and only then starts a worker. Until the first runs show what a quiet one costs, every run takes a worker.
