# Events

**Not built, and only an idea so far.** Mike hasn't said yes to this text. It comes from [what he said on December 25, 2026](../decisions.md#december-25-2026), and it's built once the queue runs by itself.

A time comes or something happens, and an agent looks at it without you. That's a run. When there's something to build, it opens tasks, and [the queue](tasks.md) does those.

| | A run | A task |
| --- | --- | --- |
| **What it is** | A look, such as a security check or a review | Real work on a repo |
| **What starts it** | A time or an event | Your yes to its text |
| **Where it is** | Only in Agent Tools | In Linear |
| **What comes of it** | A report, and tasks if it needs some | A merged change |

**An event never makes a task itself.** It starts a run, so somebody looks before anybody builds.

## What you set up once

What you set up is a job. A run is one time that it happens.

- **When:** a time by your clock, or something that happens. It can be 15 minutes late.
- **What to do,** in your words.
- **Where:** projects that you picked for the queue. Each gets a run of its own, in its repo, and the tasks go into that project.
- **Whether its tasks start right away.** That's off until you turn it on.

Saving it is your yes to every run of it, with exactly that text. You can turn it off, and **Run now** tries it at once.

Your jobs and their runs are on Tasks, below the plans. They get no tab of their own yet.

## The first one: security triage

1. **You set it up:** once a week, such as Monday at 3 in the morning, for the projects you pick. `bun audit` alone finds little new in one night. So a new problem can wait up to a week, unless you press **Run now**.
2. **When it's time, a worker starts** in a new copy of the repo and runs `bun audit`. That lists every package in `bun.lock` with a known security problem. It's free and needs no sign-in.
3. **It reads the last run's report,** and what became of the tasks from earlier ones. It leaves out what has an open task, and what you canceled.
4. **It drops what doesn't matter,** such as a problem in a tool that never goes live. The report says why.
5. **It opens tasks for the rest.** All that newer versions fix is one task, because two changes to `bun.lock` get in each other's way. What needs other code is a task of its own. Each says what could happen in this repo, and it's done when `bun audit` doesn't list it any more.
6. **You get one request in Approvals,** with each task's exact text. After your yes, the queue builds and merges them like any others.
7. **When there's nothing new, you hear nothing.**

**Why not GitHub's own alerts:** they can't read `bun.lock`, and most of your active repos have one. On `uptonm.dev` they're on, and not one has come since it moved to Bun in July 2026.

## What holds for every run

- **One run at a time for each job and project.** What comes in the meantime becomes one run after it. So do the times missed while your agents were paused, T3 Code was off, or all models were out of usage.
- **It takes one of your places for workers,** and goes before the tasks that wait. When none is free, it waits.
- **It's told to change no code.** Nothing locks that: T3 Code has no level where a worker can run a check but change nothing. So the queue takes no pull request from a run.
- **What it reads is never your word:** a security notice or a pull request can say anything. That's why its tasks wait for your yes.
- **Tasks that start right away still aren't merged without you.** You read the text and merge it yourself, as with [any task that a worker adds](tasks.md#from-a-pull-request-to-the-main-branch).
- **Quiet never means broken.** A run that fails gets one more try. Then you're told once, and not again until one has worked. You can always see when each job last ran, and what came of it.

## How to tell that it's done

In the test repo, with one old package that matters and one that doesn't:

1. The job that you set up on your phone starts by itself. It opens one task, and its report says why it dropped the other package.
2. After your yes, the queue merges the fix, and `bun audit` doesn't list that package any more.
3. The next run opens nothing, and you hear nothing. A task that you cancel isn't opened again.
4. After a pause over two of its times, there's one run.
5. When all places are taken, it waits, and starts before the next task.

## Later, with the same parts

- **Code review:** a pull request starts it, and it ends with a comment there. Not for the queue's own, which have a reader already.
- **Morning brief:** a time starts it, and it needs no repo. It ends with something to read, and a message that asks nothing doesn't exist yet.
- **Broken build:** failed checks on a main branch start it, where the queue isn't watching already.

Agent Tools looks for events every 15 minutes. Webhooks come after that.

## Not decided yet

- **Whether Agent Tools checks by itself first if anything is new,** and only then starts a worker. Until the first runs show what a quiet one costs, every run takes a worker.
