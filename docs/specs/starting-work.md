# Starting work

**It works with T3 Code 0.1.17, tried for real on December 25, 2026.** First by hand: signing in, starting a worker, sending the same start twice, looking, writing to it, stopping it in the middle, and a start in a repo, all on Supervised. Then [the queue](tasks.md) started two workers on Claude and two readers on Codex in an empty test repo, all on Auto. They reported back with our CLI, and nobody had to approve a step. Two things were only tested against a copy of T3 Code that we made: running out of usage, and a start that says how hard the model thinks. Since then, workers have done real tasks in a real repo, Agent Tools' own: UPT-238 was the first and UPT-265 the second, and the queue merged both under the workflow used that day. Now [builders merge their own approved pull requests](tasks.md#from-a-pull-request-to-the-main-branch) after the required checks pass.

A worker is an agent that does one task on a machine of yours. Today T3 Code runs it there. This page says what Agent Tools can do with a worker. Which task comes next, how many work at once and what happens after a failed try is in [Tasks](tasks.md).

## What Agent Tools can do with a worker

| | |
| --- | --- |
| **Start** | Gives it a text, a model with how hard that thinks, and a repo. It works in a copy of its own, from the default branch. The text is all that it gets |
| **Look** | Says that it works, asks, is done, failed, was stopped, is out of usage or is gone, with its last message and a link that opens it |
| **Write** | Reaches it in the middle of its work. One that has ended goes on, and still knows all that it did |
| **Stop** | Ends what it's doing. You can still write to it after |
| **Models** | Lists what a worker can run on right now, whose each one is, and how hard it can think |

- **No start makes two workers.** When the answer to one gets lost, Agent Tools sends it again with the same ID and gets the same worker.
- **"Done" only means that it stopped by itself.** Whether the task is done is for the queue to find out.
- **"Asks" means that it waits for you where it runs.** Workers are told to ask through Agent Tools. If one doesn't, you get a notification that opens it.
- **What a worker writes is never your word.**
- **A worker gets its task's difficulty and risk.** The queue uses difficulty and risk to select the builder pool. The review queue is paused. A builder can raise the labels for its own run through the CLI. If a Light builder adds Sensitive, the queue stops it and starts a builder in Standard or Hard when one is available. See [Difficulty and risk](tasks.md#difficulty-and-risk).

## Cordon a machine

Open a T3 Code destination on Machines and press **Cordon machine** to stop new work there. Work that already started can finish. Its sign-ins still work and the machine stays cordoned until you press **Uncordon machine**. You can give a proxy agent the same control with `machines_set_cordon`. The tool starts Off for every agent and uses the usual Off, Ask and Allow settings.

The [worker disk watcher](../../CONTRIBUTING.md#disk-space-on-the-t3-worker-machine) needs a separate CLI agent. Its `machines_stop_dispatch` starts Off. On Allow it can cordon any destination by exact name and environment ID. It cannot drain it or lift a cordon. The watcher needs installation and grants on each machine before it can protect it.

T3 Code destinations keep their cordons by environment ID, even if they change names. Give the MCP tool both the name and the environment ID from Machines. You can also give it the exact name first to find its IDs. An approval still names that same destination if the labels change while it waits.

The queue and Agent Tools' T3 Code launch and send tools check the cordon at dispatch. The queue can use a reachable linked T3 Code machine with write access and the project's repo and model, including when the connected machine lacks either. If a launch may already have reached a machine, its reserved place comes first and the queue looks for that worker there before retrying. A launch that T3 Code definitively refused releases its reservation once every attempt was refused. An unsent launch that waits for a cordoned machine gives its place to other eligible work. Further starts for the same repo and model stay in line while the waiting plan is active. Tasks names the cordoned destinations, and uncordoning makes the queue look again.

A linked machine that can start workers keeps its cordon while it's offline. The queue leaves unsent work waiting for it and still tries the other machines. When a launch is refused, the queue returns the task to Linear only if no attempt may already have reached a machine.

A cordon waits for launches and messages already being sent to that destination. Other destinations can still start work. A start already sent can be found on its original machine while it is cordoned.

A worker's thread identifies its destination, so the reply waits until the cordon is lifted and the linked machine is reachable. A temporary refusal from an eligible destination keeps the same try available for retry.

An unreachable linked worker or a temporarily unavailable model can leave a try waiting after a cordon is lifted. When nothing may have been sent, the try gives its place to other work, and Tasks shows that it waits to retry. For a reader reservation left over from before builders merged their own pull requests, the queue looks for its original thread and stops it if it is still running. An empty lookup can free the place more than five minutes after the latest launch admission, if that reservation is still current. For an older record without an admission time, the queue uses the reader's creation time.

Build now, Spike now and Research now are planned controls. They must check the same cordon when they dispatch. Agent Tools scheduled and event dispatch is pending in [UPT-403](https://linear.app/uptonm/issue/UPT-403), and T3 Code's own scheduler is pending in [UPT-404](https://linear.app/uptonm/issue/UPT-404).

## Queue machines and capacity

The connected T3 Code environment is the primary machine. Set its capacity in **Tasks → Queue settings**. Open a linked destination in **Machines** and select **Register for queue work** to give it its own capacity. The form starts at 3. In a registered fleet, queue launches use those destinations by environment ID. The Machines and Tasks pages show the occupied places and capacity for each machine. A reachability check through T3 Code supplies online status; an unacknowledged start still occupies a place on its original machine.

A linked Mac takes queue work only after you register it. Verify its worker access boundary before linking or registering it for queue work. That boundary can allow file access while keeping personal sign-ins, the keychain, browser sessions and devices at home out of reach.

| Work | Eligible machine |
| --- | --- |
| Ordinary builds | Primary first, then a reachable registered destination with the repo, model, access and a free place |
| Long suites and work that needs Home Connection or other local data | Primary only. Label the Linear task `heavy-suite`, `home-connection` or `primary-only` before approval |
| Queue tasks requiring the always-on machine because of a schedule or event | Primary only, with `scheduled-run` or `event-run`. The actual scheduler integration is tracked separately |
| A saved checkpoint or a start with an uncertain reply | Original machine and thread. It waits there until work can safely continue |
| A new try after a confirmed failure | Any eligible destination for the task. If the machine changes, the new worker is told where to find existing work |

Primary-only tasks get the first opportunity to start from the ready list. When the laptop is unreachable, eligible work goes to the primary up to its cap and the rest waits in Tasks. On return the queue fills free places normally. The owner's model order and usage limits still apply.

## Drain a machine

Open **Machines**, choose the T3 Code destination and press **Drain machine** before disconnecting it. The cordon takes effect before the first checkpoint request. Agent Tools looks across projects, including subagents, and asks running threads to push their own branch, note progress on their issue and end their turn. Threads waiting for you, a review, another thread or a background task appear separately. They get no checkpoint request.

A queue worker sends its private progress note and next step with its checkpoint. The queue verifies the pushed commit in the plan's repo and notes that commit on the Linear issue. A reader with no changes can checkpoint with just a private note. Other threads report the branch and commit in their final reply for that turn. Agent Tools checks the pushed head in the thread's GitHub project. Work with no verifiable checkpoint stays on the list for you to check.

Wait for **Drained** and **0 running**. A push alone is insufficient while a turn is still running. The report names the stopped threads and their branches and commits. It also lists PR watches, monitors and other background work T3 Code reports, including on completed threads. Re-arm those that stop when you take the machine offline. The report stays in **Activity** after you uncordon.

After five minutes **Drain timed out** names what still needs checking and why. A machine that cannot be reached or fully inventoried cannot confirm zero. Drain never forces a stop. Only you decide whether to stop a thread separately. The machine stays cordoned even at zero. Press **Uncordon machine** when it is ready. Queue workers resume in their original threads as places become free.

Both proxy tools start Off. To give a proxy control, set **Drain a worker machine** and **Set machine cordon** to Allow for its own MCP sign-in. Keep them Off for workers. Worker CLI sign-ins cannot drain or uncordon any machine, even with a grant. Call `machines_drain_machine` with the exact name and environment ID. One call starts the drain. Repeating it shows progress without restarting the timer. The proxy gets counts, status and verified commit IDs. Names, branch text and monitor details stay on the owner's pages. Use `machines_set_cordon` with `cordoned` false to undrain.

## MacBook power helper

A registered MacBook takes new work while its helper reports that it is awake, plugged in, open and below serious thermal pressure. Unplugging, closing the lid, sleep and thermal pressure ask active queue workers to save a checkpoint when the report reaches Agent Tools. A closed or sleeping MacBook can lose its connection before it reports. The signal expires after 45 seconds, which blocks new starts and leaves running work alone. For a planned departure, use **Drain machine** and wait for **Drained** before disconnecting.

When the MacBook is ready and reports again, the queue fills free places at its usual rate. It keeps any manual cordon until you clear it. The helper sends one boolean and uses a sign-in that can only report for its paired machine. The server keeps the current signal or expiring lease in an unlogged table, with no history of power changes, sleep times or usage.

After the worker access check and registration, run this on the MacBook from the Agent Tools checkout, as your normal macOS user with Apple's command line tools installed.

```sh
bash scripts/worker-power/install.sh https://tools.uptonm.dev
```

The helper prints a pairing code. In **Machines**, open the MacBook, enter that code under **Power helper**, and press **Pair power helper**. If you registered the MacBook before the helper was available, save its capacity again to show the pairing form. The code identifies the helper without showing its sign-in. Only the owner pairs it.

To remove the helper, run `bash scripts/worker-power/uninstall.sh` on the MacBook. Select **Sign out helper** on Machines to end its sign-in. The MacBook then waits for a new helper before it can take queue work.

## What can take T3 Code's place

Whatever can do these five things. Only one part of the code knows T3 Code, and none of our work is kept there: no queue, tries, schedules, approvals or questions. The same test runs against T3 Code's part and against pretend workers that know nothing of it.

**The question for each change:** if T3 Code were gone tomorrow, would only that one part have to be written again?

## How T3 Code does it

- **You sign in there every 30 days,** and pick how much every worker may do without asking: see [setup](../setup.md#t3-code). When the sign-in ends, work waits for the next one.
- **You pick Auto.** A worker can then change files, run commands, push code and open pull requests without asking you. A check that comes with its model stops most of what looks dangerous, but not everything. On a lower level it would stop and ask you before commands, and Full access has no such check.
- **A worker doesn't get the connectors of your Claude and ChatGPT accounts,** such as Gmail. T3 Code can't leave them out for a single start. So next to your own entry for Claude and for Codex stands one for workers, with them switched off. Every start goes there, and without that entry nothing starts. Your order of models stays as it is, and so do your own threads. T3 Code doesn't tell us what's switched off in an entry, so we only know it by its name. See [setup](../setup.md#entries-for-workers).
- **That's no wall.** Our CLI on that machine still counts as you, with your Gmail too, until you [guard it](../setup.md#a-machine-where-nothing-counts-as-you).
- **A model without a check of its own asks at every step,** also on Auto. Claude and Codex have one.
- **That sign-in can also read every thread and merge pull requests.** T3 Code has no smaller one. It's kept encrypted, in one place, and no agent gets it.
- **A worker is a thread,** named after the first line of its text, with a short mark to find it again.
- **A repo needs exactly one project there.** Otherwise nothing starts, and the message says what to do.
- **A worker's copy of the repo has no packages in it.** T3 Code skips a project's set-up command on Auto, so the queue's text tells the worker to install them itself, the way the repo says.
- **How hard a model thinks is an option of T3 Code's,** with another name at each provider. One that a model doesn't have is left out, and it starts with T3 Code's default.
- **Out of usage is read from T3 Code's words.** With words that are new to us, the worker counts as failed.
- **Helpers that a worker starts by itself aren't seen,** and don't count for how many work at once.

## What was different before

Why is in [the decisions](../decisions.md).

| Before | Now |
| --- | --- |
| Agents could take a task themselves, Muse too | The queue gives out the work, and Muse gets none |
| Three kinds of tasks, each with its agent | One order of models for everything |
| Out of usage: you wait or pick another | The next model in your order takes over |
| One task at a time for each agent, for an hour, five a day | One number for how many work at once, and no other limit |
| A quiet worker was stopped | You get a notification |
| Schedules, triggers and Claude on Boris were part of this | They're [ideas](../roadmap.md#ideas). The plan for them is in [this page's older version](https://github.com/uptonm/agent-tools/blob/65aff31/docs/specs/starting-work.md) |
