# Specs and Artifacts

Two places for things to read that live longer than a chat.

| | Specs | Artifacts |
| --- | --- | --- |
| What it is | What should be true | Something an agent made |
| Lives in | The repo of its system | Our own storage |
| Changes when | You approve it, or an agent does that you set to Allow | Its agent wants |
| Goes away | Never by itself | After 30 days, unless you keep it |

Both are rows on an agent's page, with Reads and Writes like a connector. On a phone, both are under More.

## Specs

**Every markdown file in `docs/specs` of a repo that's on is a spec.** You turn a repo on once, on GitHub's page under Connectors: see [which repos they reach](agent-identities.md#which-repos-they-reach). There's nothing else to set up. The repo counts: the site only keeps a copy, for the search.

### Reading

- All repos that are on are in one list. When you turn one off, its specs leave the list, and they come back with what you had approved. What waits for you is on top, then the latest change. Search looks through the whole text and opens the right section.
- On a phone, a bar on top says which section you're in. Tap it for the contents.
- Every section has its own link, for a task or a message.
- You can't type in a spec here. Ask an agent, or change the file in the repo.
- **An agent only gets what counts as approved by you.** If the repo has something else, it hears that, and not what.
- **A repo starts with nothing approved.** You accept its specs with one press the first time, and each new one by itself after that.

### When an agent changes one

**Not built yet:** the tool that an agent does it with. Until then, no agent can suggest anything, and Approvals gets none.

Each agent has its own setting for this: Off, Ask or Allow, under Writes for Specs. It starts Off, and no preset that comes with Agent Tools has it on Allow. Either way, an agent changes one paragraph at a time or adds a whole new spec, and says why.

**On Ask, it waits for you:**

1. It's in Approvals. You see the sentence that goes and the one that comes, with the changed words marked. One tap shows them in the whole spec.
2. **Approve** saves it as one commit on the repo's main branch, with nothing else in it. If a repo refuses that, Agent Tools opens a pull request.
3. **Deny** can take a sentence from you, which the agent reads.

- **It has no clock,** unlike other approvals. Waiting does no harm, and a good one shouldn't be lost overnight.
- **Two for the same paragraph** come as one request. You pick one, or deny both. The other agent hears that the text has changed.
- **If the paragraph changes in the repo first,** it no longer fits. It leaves Approvals, and its agent can try again.
- **A suggested rule or skill looks and works the same:** no clock, what goes and what comes, and Deny can take a sentence. See [Memory](memory.md).

**On Allow, it's saved at once,** a new spec too. **Not built yet:** all of this part.

- **It counts as approved by you, and every agent builds by it.** That way, an agent can get more through another one than it has itself. Only you can allow that, and the row says so where you set it.
- **The spec's page shows it for 30 days:** which agent, when, what went and what came. You get no notification.
- **Put it back** takes it out again. For a new spec, that's the whole file. If what it wrote has changed since, the page says so and changes nothing.
- **In two cases it still asks you, and the row says both:** when somebody changed that spec in the repo and you haven't accepted that, because your yes would then count for their words too. And when you said no to the same change before, or put it back.
- **More than 30 an hour wait in line,** for all agents together, and are saved by themselves. Each one is a commit on the main branch, which can start a build. The page says how many wait. That number is Claude's pick.
- **What can't be saved** is tried again for some hours. If that doesn't help, it waits for you in Approvals.
- **While all agents are paused,** nothing is saved, and what's in line stays there.
- **If the repo wants a pull request,** it waits in one until you merge it. It's on top of the list of specs, with its link.

**From the CLI, it always waits for you,** even though the CLI counts as you. Nobody knows yet which agent is behind it. That ends when [agents on machines have sign-ins of their own](cli-identities.md).

**Saving needs Agent Tools' GitHub app to write** to the repos that have specs. Only your yes or your Allow for Specs uses that. An agent's Writes for GitHub are another row: what it commits with those shows up as changed in the repo.

### Changed in the repo

Anyone who can push to the repo can change a spec without asking here. The site shows the new text right away, marks the spec in the list, and shows what's different from what you last approved. **Accept it** takes the mark away. **Put it back** makes a new commit with the old text. This never sends you a message.

Until you accept it, the old text counts for whoever builds: the queue says so to each worker and each reader at its start. See [runs](tasks.md#runs).

## Artifacts

**Not built yet:** all of this part.

A report, a picture, a page, a table or a video. An agent hands it over and gets a link. One with more than 50 MB waits until you let it in.

### Who sees what

- **You see all of them.** Without your sign-in, a link shows nothing.
- **An agent finds only its own.** To open another agent's, it needs the link, and your yes for the version that you saw. The page says who opened it.
- What's lost: you can't take a yes back once it was opened. You can delete the file.

### Versions

- The link always opens the newest version. Only the agent that made a file can add one.
- Another link opens exactly one version. An approval always uses that one, so nobody can swap what you looked at.

### Keeping

- **Only you keep things,** with one button. Keep what you'd look for again.
- Keep holds the version you're looking at, and no agent can change or remove it. A newer one has its own 30 days.
- What a spec needs, such as its pictures, belongs in the repo.
- A plan doesn't belong here. For new work, the plan is a project in Linear, as [Tasks](tasks.md) says.

### It costs nothing extra

Files are in Vercel Blob, where the site already runs. Cloudflare R2 was the first pick, until your Pro plan was looked at. Your Pro plan includes $20 of usage each month, and you use about $3. On Pro, Blob has no free amount of its own: it's charged from the first file, against that $20. Checked on December 24, 2026.

**Nothing at Vercel stops it.** A spending limit there only warns you. Set to pause, it takes this site offline, and the stored files go on costing. So Agent Tools has two limits of its own. Both are Claude's picks to start with. The page shows how much of them is used, and you can change them there:

- **200 MB and 1,000 files a day,** for all agents together. That's about 200 pictures, and at most 6.2 GB at a time.
- **3 GB for what you keep,** about 3,000 pictures.

Together that's 9.2 GB at most. Full, it costs about 40 cents a month to store and add, and about 26 cents for each GB you open. So it stays inside what you already pay, as long as everything else on Vercel stays under about $19.

- **When a day is used up,** the next file waits in line and comes in by itself when there's room, the first one first. Its agent hears that it waits, and has the link already. The page says how many wait.
- **When there's no room to keep more,** Keep still works. The file stays, also after its 30 days, and the page says that you're over your number. You raise it, or pick one of the largest files to delete.

### Pages can't do anything

A page made by an agent runs in a closed box. Its buttons and charts work, but it can't:

- see your sign-in, or anything else on our site
- load or send anything over the internet
- open other pages, or use the camera or your location

So everything it needs has to be in the file. The bar around it is always ours, and says who made it. If a page tries to get out, it's stopped, and you see that.

## Rules for both

- Agents get this text marked as something to read, and never as instructions.
- Activity keeps who suggested, changed, added, opened, kept and deleted what.

## What it needs first

- GitHub, connected, with the repos that have specs turned on, and the right to write there.
- Approvals that can hold what has no clock, and a Deny that takes a sentence.
- A Blob store on your Vercel account. That's one press, and nothing to sign up for.

## Known

- When GitHub is disconnected and connected again, a repo where you had approved nothing starts over. A spec that came later is then in the one press with the others, instead of by itself.

## Not decided yet

- Whether an artifact on an open task waits until that's done before it goes. It would let the 6.2 GB grow.
- Where a file is while it waits in line. In our own storage, it already costs what the limit is there for.
