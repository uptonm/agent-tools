# Questions for Mike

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

Not for Mike. For Claude and the other five.

- **starting-work:** a try is a run. Claiming a task starts the run, and the run ends with the claim. If a run can start before a claim, tries need a record of their own.
- **starting-work:** a ready task has room for "start it now" and for who was asked. Neither is drawn here. "For one agent by name" only says who may claim.
- **messages:** a question to Mike isn't a gate. A task that waits for his answer has to keep its claim, or the next agent takes it and asks the same thing.
- **Approvals, which exists:** today a request runs out after a day. A gate must not, and its two buttons aren't always "Approve" and "Deny".
- **files:** an epic links to one heading of a spec, and "what it made" can be an artifact.
- **Agents, which exists:** Tasks becomes one more line in an agent's levels and in the presets.
- **Phone navigation:** it has five places. These pictures keep the five from the early drawings: Approvals, Messages, Specs, Tasks, More. The pictures for files keep today's five.

## What the August board taught

From `docs/specs/003-WORK-TRACKING.md` in `home`.

- **A backlog for a person and a queue for a machine are different things.** There, the task carried the lock, the heartbeat and the failure count. Here those stay in Agent Tools, and Linear keeps only what a person would want to read.
- **"An empty board and a dead board are identical in the data."** So the empty page says which agents are looking for work, and when each last looked.
- **Its dispatcher ticked every minute and skipped every task that nobody was assigned to, without a word.** So "nobody can take it" is a state with a number on the tab.
- **It grew four boards, about forty routes and fifty commands for 47 tasks.** Here an agent can do six things: look for work, claim, say where it is, finish, add work, add a gate.
- **A file that reads as open work, and isn't, misleads.** So nothing but Linear says what's open.
