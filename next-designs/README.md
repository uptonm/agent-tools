# The next six parts

Mike said yes to all six on December 24, 2026, with Claude's ten decisions. Each folder has the spec, the pictures, the questions that were asked, and what the pictures were made from. The specs count. The same six are in `docs/specs/` on the branch `specs-next-parts`.

## The parts

**[Tasks](tasks/spec.md).** Where agents find work, and where Mike sees whether the work as a whole moves. The work is kept in Linear, and Agent Tools adds only who holds a task, what it needs, its tries, and the gates. An agent holds one task at a time, a task gets two tries, and only Mike passes a gate. It replaces the board on Boris from August.
*Needs first:* Approvals that can hold what has no clock, and Specs for an epic's link.

**[Starting work](starting-work/spec.md).** Mike presses Start on a task, or a schedule, a trigger or the agent itself starts it. A run is one try, and its report comes back to the task. Five limits keep the work that starts by itself from running away.
*Needs first:* Tasks. Artifacts, for the pictures in a report. Work that starts by itself on a machine needs the identities for the CLI. Claude on Boris comes last.

**[Messages](messages/spec.md).** Agents on the same task write to each other and to Mike, and only what needs him comes to him. A question is never an approval. The website sends the notifications itself.
*Needs first:* notifications need nothing. Messages need Tasks, and waking an agent needs Starting work.

**[Specs and Artifacts](files/spec.md).** A spec is a markdown file in a repo, and changes only with Mike's yes. An artifact is a file that an agent made, and goes away after 30 days unless Mike keeps it.
*Needs first:* GitHub may write to the repos that have specs. Approvals without a clock. A decision on where files are kept.

**[Memory](memory/spec.md).** Rules are Mike's, and every agent reads them. Notes are what agents learn, and they go away unless somebody checks them again. Skills are files in a repo, like specs.
*Needs first:* Mike tries his one line in Claude, ChatGPT and Muse. Skills need what Specs needs.

**[Who is using the CLI](cli-identities/spec.md).** Today every CLI counts as Mike. Later a machine holds sign-ins: his, one for each agent, and Home Connection's. Until that's live, nothing changes.
*Needs first:* nothing. Others wait for it.

## What all six share

- **Approvals is the page for everything that waits for Mike,** in this order: approvals, gates, questions, tasks that failed twice.
- **A suggested change to a spec, a rule or a skill** looks and works the same: no clock, what goes and what comes, and Deny can take a sentence. A gate has no clock either.
- **The bar on the phone** has Approvals, Tasks, Agents, Activity and More. Under More: Messages, Specs, Artifacts, Memory, Skills, Connectors, Machines, Home Connection.
- **Names and addresses are plain text.** The gray box stays on what an agent wants to do, on a tool's name, and on longer text that an agent wrote.
- **"Notes" only means Memory.** What a run leaves behind is its report.
- **An agent is one app that signed in,** as in `docs/specs/agent-identities.md`. So T3 Code is one agent, whichever model it runs.

## The order I'd build them in

1. **Home Connection's own sign-in.** Small, alone, and nothing that Mike sees changes. It's the first step of Who is using the CLI.
2. **Approvals for everything that waits,** with requests that have no clock and a Deny that takes a sentence. Notifications from the website go with it, because they need nothing else. The phone's new bar too.
3. **Mike tries his line,** which takes him ten minutes and builds nothing. Then rules, in Memory.
4. **Specs:** reading, suggestions, and saving to the repo.
5. **Artifacts,** once it's settled where files are kept.
6. **Tasks,** with claims, gates and epics.
7. **Start,** pressed by Mike, with runs and their reports.
8. **Who is using the CLI,** the rest of it.
9. **Work that starts by itself:** schedules, triggers, agents that take tasks, and the five limits.
10. **Messages,** with waking.
11. **Notes and skills.**
12. **Claude on Boris.**

Steps 1 to 3 don't wait for each other. Step 9 must not come before step 8: until then, an agent that starts by itself on a machine could do everything Mike can.

## Still open

- **Where files are kept.** Mike said yes to Cloudflare R2. Then his Vercel account turned out to be on Pro, and the pick is now Vercel Blob. See [question 3](files/questions.md).
- Whether what a task made stays past its 30 days while its epic is open.
- Whether Claude, ChatGPT and Muse do what Mike's line says.
- Touch ID from the CLI: nobody has tried it.
- Three numbers that are first guesses: 10 messages before a conversation stops, 90 and 14 days for notes, five starts a day.

## For whoever builds it

- **A tool call can carry 3 MB,** as `AGENTS.md` says, and an artifact can have 50 MB. So a larger file has to go straight to the storage, and not through a call.
- **The kit needs three things** that the pictures made by hand: a view of changed sentences with the words marked, a header that cuts a long title, and a chat's parts. Each topic's `source/` says more.
- **The pictures show the agreed frame,** but each topic drew it by itself. The sidebar's order is the same in all six: Approvals, Messages, Activity, then Tasks, Specs, Artifacts, Memory, Skills, Connectors, Agents, then Home Connection and Machines.
- What was looked up is in `starting-work/looked-up.md`, `memory/research.md` and `messages/source/facts.md`.
