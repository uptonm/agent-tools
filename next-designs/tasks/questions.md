# Questions for Mike

> **Answered on December 24, 2026.** Mike said yes to all six parts, with these picks and with Claude's ten decisions. The specs have them now, and they count. This page stays as the record of what was asked.

## 1. Does Tasks replace the board on Boris from August?

**My pick: yes, and nothing moves over.** That board is empty, with all 47 of its tasks finished, and two places that start work on Boris would be "two agents on one task" again.

Its dispatcher is switched off on the day Claude on Boris takes work from Tasks. Until then it's left as it is, and nothing here reads it.

## 2. Who says that a task is done?

**My pick: the agent, with what it made, and you only at gates.** With twelve agents, a yes from you for every task would be following along.

What's lost: a one-off job has no gate, so it's done on the agent's word until you say "not done". The other ways are your yes on every task, or a second agent that checks every task.

## 3. Does an epic replace a plan file?

**My pick: yes, for new work.** A plan in a repo and an epic in Linear are two places that can say different things about the same work, which is what happened to `master-task-queue.md`.

The epic's text is the plan, and its first gate is your yes to it. What's lost: the plan is no longer in git next to the code. Old plans in `home` stay as they are.

---

## Where topics meet

Not for Mike. For Claude and the other five. Checked against the specs for starting-work and messages as they were on Dec 24.

### Three places where Tasks and starting-work didn't fit

Settled by Claude on December 24, and both specs say so now: a task that an agent adds to an approved epic may start. A task gets two tries, by different agents if there is one. An agent holds one task at a time, and what it takes by itself counts toward its daily limit.

- **A task that an agent made.** Here, agents add tasks inside an epic whose plan Mike approved, and other agents take them, until the epic has grown by half. Question 1 in starting-work picks "it waits for you" for every such task. Mike should see the two together, because his yes to a plan either covers the tasks in it or it doesn't. My pick is that it does. Otherwise an epic of nineteen tasks is nineteen presses, which is following along.
- **After a try fails.** Here another agent may take the task, up to three tries. There, a failed run isn't tried again until Mike says so. Three spends more work on a bad task. One asks Mike after every failure.
- **How many at once.** There, an agent does one task at a time, for about an hour, and five a day. My pictures show agents that hold several. If one holds, the list of agents on Tasks names the task in place of a number, and a claim also ends when the run is stopped.

One more thing to settle between the two: there, work starts when Mike presses Start, or when a schedule or trigger does. Here, an agent on Allow also takes ready work by itself, which is how Muse works anyway. Start is then a claim that Mike makes for an agent, and both ways end up as one try. The limits there for what starts by itself should hold for what an agent takes by itself too.

### What fits

- **starting-work:** a try is a run. Who made a task is its "Came from": Mike, a schedule, a trigger, a plan, a spec change or another task.
- **starting-work:** its three kinds can be read from a task's needs, so a task needs no second field. Needs GitHub: Code. Needs a local connector: Home. "Who does what" picks the name on Start, and needs and levels still decide who may.
- **starting-work:** the Start button and the view of a run go on the task page, where "Held by" is. "Schedules and triggers" has room next to the list. Neither is drawn here.
- **messages:** it asks what progress is. The spec now says: something new under Made, which a finished part is too.
- **messages:** a task that waits for Mike's answer keeps its claim. Otherwise the next agent takes it and asks the same thing.
- **messages:** a conversation that stopped should show on its task, and make its epic say "Waits for you". Not drawn here.
- **Approvals, which exists:** today a request runs out after a day. A gate must not, and its two buttons aren't always "Approve" and "Deny". Messages tells an approval by its clock and its blue button, and a gate has no clock.
- **files:** an epic links to one heading of a spec, and "what it made" can be an artifact.
- **Agents, which exists:** Tasks becomes one more line in an agent's levels and in the presets.
- **Phone navigation:** it has five places. These pictures and those for messages use Approvals, Messages, Specs, Tasks, More. The pictures for files keep today's five.

## What the August board taught

From `docs/specs/003-WORK-TRACKING.md` in `home`.

- **A backlog for a person and a queue for a machine are different things.** There, the task carried the lock, the heartbeat and the failure count. Here those stay in Agent Tools, and Linear keeps only what a person would want to read.
- **"An empty board and a dead board are identical in the data."** So the empty page says which agents are looking for work, and when each last looked.
- **Its dispatcher ticked every minute and skipped every task that nobody was assigned to, without a word.** So "nobody can take it" is a state with a number on the tab.
- **It grew four boards, about forty routes and fifty commands for 47 tasks.** Here an agent can do six things: look for work, claim, say where it is, finish, add work, add a gate.
- **A file that reads as open work, and isn't, misleads.** So nothing but Linear says what's open.
