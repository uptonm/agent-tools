# Specs and Artifacts

Two places for things to read that live longer than a chat.

| | Specs | Artifacts |
| --- | --- | --- |
| What it is | What should be true | Something an agent made |
| Lives in | The repo of its system | Our own storage |
| Changes when | You approve it | Its agent wants |
| Goes away | Never by itself | After 30 days, unless you keep it |

Both are rows on an agent's page, with the same four levels as a connector.

## Specs

**Every markdown file in `docs/specs` of a repo that GitHub is connected to is a spec.** There's nothing to set up. The repo counts: the site only keeps a copy, for the search.

### Reading

- All repos are in one list. What waits for you is on top, then the latest change. Search looks through the whole text and opens the right section.
- On a phone, a bar on top says which section you're in. Tap it for the contents.
- Every section has its own link, for a task or a message.
- You can't type in a spec here. Ask an agent, or change the file in the repo.

### A suggestion

1. An agent suggests new text, or a new spec, and says why.
2. It waits in Approvals. You see the sentence that goes and the one that comes, with the changed words marked. One tap shows them in the whole spec.
3. **Approve** saves it as one commit on the repo's main branch, with nothing else in it.
4. **Deny** can take a sentence from you, which the agent reads.

- **Every suggestion asks, also on Allow.**
- **It has no clock,** unlike other approvals. Waiting does no harm, and a good one shouldn't be lost overnight.
- **Two suggestions for the same paragraph** come as one request. You pick one, or deny both. The other agent hears that the text has changed.
- **If the paragraph changes in the repo first,** the suggestion no longer fits. It leaves Approvals, and its agent can try again.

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

### It stays free

Files are in Cloudflare R2. It's free up to 10 GB, with 1 million files added and 10 million opened a month. Checked on December 24, 2026.

**Past 10 GB, Cloudflare doesn't stop. It charges.** So Agent Tools stops first:

- **200 MB and 1,000 files a day,** for all agents together. That's about 200 pictures, and at most 6.2 GB at a time.
- **3 GB for what you keep,** about 3,000 pictures.

Together that's 9.2 GB at most:

- **When a day is used up,** the agent is told to try tomorrow. You hear nothing.
- **When there's no room to keep more,** you notice only when you press Keep. You see the largest files you kept, and pick one to delete.

If our limits ever failed, each extra GB would cost about 2 cents a month.

### Pages can't do anything

A page made by an agent runs in a closed box. Its buttons and charts work, but it can't:

- see your sign-in, or anything else on our site
- load or send anything over the internet
- open other pages, or use the camera or your location

So everything it needs has to be in the file. The bar around it is always ours, and says who made it. If a page tries to get out, it's stopped, and you see that.

## Rules for both

- Agents get this text marked as something to read, and never as instructions.
- Activity keeps who suggested, added, opened, kept and deleted what.

## Not decided yet

- Whether an artifact on an open task waits until the task is done before it goes.
- Whether other files, such as the plans in `home`, belong here.
