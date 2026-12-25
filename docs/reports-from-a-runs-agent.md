# A run's report only from the agent it was given to

**Not built.** This says what to build for UPT-241, on `queue-sign-ins`, on top of `c1ba6458`. It goes live together with the sign-ins (UPT-118). Once it's built, [Tasks](specs/tasks.md) says all of it, and this page goes.

**Why.** `runOf` in `apps/mcp/queue/report.ts` takes a run's ID only from a machine. Once Mike guards the machine where T3 Code runs, its sign-in is an agent's, and every worker would be refused.

**One thing isn't decided, and the lead decides it before anybody builds:** how the queue learns which agent a run was given to. It can't know at the start, because T3 Code only gets a text and a model. This page takes the first way.

1. **The first call that names a run makes it that agent's** (my pick). Nothing to set, and it works with any agent that Mike adds there. Until that first call, only the run's ID protects it, as today.
2. Mike picks the workers' agent on Tasks. A run is safe from its start, but it's one more thing to set, and it breaks when a second agent works there.

## What's taken, and what's refused

The first call that names a run, from an agent that signed in with the CLI on a machine, saves that agent in the run's row. In one step, and only while the row has none.

| Who names the run                                     | What happens                                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------- |
| The run's agent                                       | Taken                                                                              |
| The owner's own CLI                                   | Taken, as today. It has no limits, and it never becomes the run's agent            |
| Any other agent                                       | Refused with the words for a run that doesn't exist, so nobody can try IDs         |
| An agent that signed in at Clerk, such as a connector | Refused as today, with the advice to use the CLI. It never becomes the run's agent |

- **A reader may only report.** `tasks_add_task` with a reader's run is refused in `addTask` itself. Today nothing stops that. No preset decides it.
- **A request that a run waits for** has to be one that the run's own agent asked. Another agent's is refused like one that doesn't exist. From the owner's own CLI, any request of theirs counts, as now.
- `access/may-call.ts` still decides first, so the workers' agent needs Tasks' Reads and Writes on Allow. On Ask, each report would wait in Approvals.
- When each run has a sign-in of its own later, the same column is filled at the start. Nothing else changes.

## The switch

1. This goes live. T3 Code's sign-in still counts as Mike, so workers report as before, and no run gets an agent.
2. Mike sets what Unnamed may do on T3 Code's machine, with Tasks on Allow, and then guards that machine. The lead tells him when.
3. From then on the same token is Unnamed's. **A run that's open goes on:** its next report comes from Unnamed, makes the run Unnamed's, and is taken. Nothing is started again, and no report is lost.
4. A sign-in only ever loses rights, so there's no way back to build.

## What it touches

- A column `agent_id` on `runs`. That's a migration: ask the lead for its number before writing it.
- `db/queue.ts` saves the agent, and `runOf`, `addTask` and `waits` in `queue/report.ts` check it.
- `calledBy` only has the agent's ID. Whether it signed in with the CLI is in `caller.machine`, which `ownContext` in `calls/tool-context.ts` can pass on. Nothing in `auth/` or `access/` changes.
- The spec: the first two points under "What isn't built", the table of tools, and under "Known, and left so" what stays open. Two workers of the same agent can name each other's runs, so a worker can still say "fine" as the reader of its own pull request. Both may do the same.

## Tests

In `tests/queue.test.ts`, on a machine whose sign-in counts as Unnamed, as `unnamed()` in `tests/sign-ins.test.ts` makes one:

1. A worker and a reader report, and each run is Unnamed's afterwards.
2. Another agent's report, new task and "waiting" for such a run are refused with the words for an unknown run, and nothing changes.
3. Two agents name a new run at the same time: one is taken, and the other is refused.
4. A reader that tries to add a task is refused. An agent at a connector is refused as today.
5. The switch: a run reports from the owner's machine, that machine is guarded, and the same token's next report is taken.
6. The owner's own CLI still reports for a run that has an agent.
7. "Waiting" with another agent's request is refused, and with the run's agent's own it's taken.
8. With Tasks' Writes off for Unnamed, the call is refused before it reaches the queue.

It decides who may do what. So each refusal gets a deliberate break, and a fresh model reviews it together with the sign-ins.
