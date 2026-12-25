# Specs and Artifacts

Two places for things to read that live longer than a chat.

| | Specs | Artifacts |
| --- | --- | --- |
| What it is | What should be true | Something an agent made |
| Lives in | The repo of its system | Our own storage |
| Changes when | You approve it | Its agent wants |
| Goes away | Never by itself | After 30 days, unless you keep it |

Both are rows on an agent's page, with Reads and Writes like a connector. On a phone, both are under More.

## Specs

**Every markdown file in `docs/specs` of a repo that GitHub is connected to is a spec.** There's nothing to set up. The repo counts: the site only keeps a copy, for the search.

### Reading

- All repos are in one list. What waits for you is on top, then the latest change. Search looks through the whole text and opens the right section.
- On a phone, a bar on top says which section you're in. Tap it for the contents.
- Every section has its own link, for a task or a message.
- You can't type in a spec here. Ask an agent, or change the file in the repo.
- **An agent only gets what you approved last.** If the repo has something else, it hears that, and not what.
- **A repo starts with nothing approved.** You accept its specs with one press the first time, and each new one by itself after that.

### A suggestion

1. An agent suggests new text, or a new spec, and says why.
2. It waits in Approvals. You see the sentence that goes and the one that comes, with the changed words marked. One tap shows them in the whole spec.
3. **Approve** saves it as one commit on the repo's main branch, with nothing else in it. If a repo refuses that, Agent Tools opens a pull request.
4. **Deny** can take a sentence from you, which the agent reads.

- **A suggestion changes nothing by itself.** On Allow, an agent may suggest without asking. What it suggests still waits for you, because that's what a suggestion is.
- **Saving needs Agent Tools' GitHub app to write** to the repos that have specs. Only the step after your yes uses that, and no agent gets it.
- **It has no clock,** unlike other approvals. Waiting does no harm, and a good one shouldn't be lost overnight.
- **Two suggestions for the same paragraph** come as one request. You pick one, or deny both. The other agent hears that the text has changed.
- **If the paragraph changes in the repo first,** the suggestion no longer fits. It leaves Approvals, and its agent can try again.
- **A suggested rule or skill looks and works the same:** no clock, what goes and what comes, and Deny can take a sentence. See [Memory](memory.md).

### Changed in the repo

Anyone who can push to the repo can change a spec without asking here. The site shows the new text right away, marks the spec in the list, and shows what's different from what you last approved. **Accept it** takes the mark away. **Put it back** makes a new commit with the old text. This never sends you a message.

## Artifacts

A report, a picture, a page, a table or a video, up to 50 MB each. An agent hands it over and gets a link.

### Who sees what

- **You see all of them.** Without your sign-in, a link shows nothing.
- **An agent finds only its own,** and can open another one if it was given the link. The page says who opened it.
- What's lost: you can't take a link back. You can delete the file.

### Versions

- The link always opens the newest version. Only the agent that made a file can add one.
- Another link opens exactly one version. An approval always uses that one, so nobody can swap what you looked at.

### Keeping

- **Only you keep things,** with one button. Keep what you'd look for again.
- Keep holds the version you're looking at, and no agent can change or remove it. A newer one has its own 30 days.
- What a spec needs, such as its pictures, belongs in the repo.
- A plan doesn't belong here. For new work, an epic's text is the plan, as [Tasks](tasks.md) says.

### It costs nothing extra

Files are in Vercel Blob, where the site already runs. Cloudflare R2 was the first pick, until your Pro plan was looked at. Your Pro plan includes $20 of usage each month, and you use about $3. On Pro, Blob has no free amount of its own: it's charged from the first file, against that $20. Checked on December 24, 2026.

**Nothing at Vercel stops it.** A spending limit there only warns you. Set to pause, it takes this site offline, and the stored files go on costing. So Agent Tools stops first:

- **200 MB and 1,000 files a day,** for all agents together. That's about 200 pictures, and at most 6.2 GB at a time.
- **3 GB for what you keep,** about 3,000 pictures.

Together that's 9.2 GB at most. Full, it costs about 40 cents a month to store and add, and about 26 cents for each GB you open. So it stays inside what you already pay, as long as everything else on Vercel stays under about $19.

- **When a day is used up,** the agent is told to try tomorrow. You hear nothing.
- **When there's no room to keep more,** you notice only when you press Keep. You see the largest files you kept, and pick one to delete.

### Pages can't do anything

A page made by an agent runs in a closed box. Its buttons and charts work, but it can't:

- see your sign-in, or anything else on our site
- load or send anything over the internet
- open other pages, or use the camera or your location

So everything it needs has to be in the file. The bar around it is always ours, and says who made it. If a page tries to get out, it's stopped, and you see that.

## Rules for both

- Agents get this text marked as something to read, and never as instructions.
- Activity keeps who suggested, added, opened, kept and deleted what.

## What it needs first

- GitHub, connected, with the right to write for the repos that have specs.
- Approvals that can hold what has no clock, and a Deny that takes a sentence. Gates in [Tasks](tasks.md) need the same.
- A Blob store on your Vercel account. That's one press, and nothing to sign up for.

## Not decided yet

- Whether an artifact on an open task or epic waits until that's done before it goes. It would let the 6.2 GB grow.
