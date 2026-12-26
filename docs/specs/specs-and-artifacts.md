# Specs and Artifacts

Two places for things to read that live longer than a chat.

| | Specs | Artifacts |
| --- | --- | --- |
| What it is | What should be true | Something an agent made |
| Lives in | The repo of its system | The repo that its work is about |
| Changes when | You approve it, or an agent does that you set to Allow | An agent saves it again |
| Goes away | Never by itself | When you delete it |

Both are rows on an agent's page, with Reads and Writes like a connector. On a phone, both are under More.

## Specs

**Every markdown file in `docs/specs` of a repo that's on is a spec.** You turn a repo on once, on GitHub's page under Connectors: see [which repos they reach](agent-identities.md#which-repos-they-reach). There's nothing else to set up. The repo counts: the site only keeps a copy, for the search.

### Reading

- All repos that are on are in one list. When you turn one off, its specs leave the list, and they come back with what you had approved. What waits for you is on top, then the latest change. Search looks through the whole text and opens the right section.
- On a phone, a bar on top says which section you're in. Tap it for the contents.
- Every section has its own link, for a task or a message.
- **A diagram written in Mermaid is drawn,** in its place in the text. **Not built yet:** today you see how it's written.
- You can't type in a spec here. Ask an agent, or change the file in the repo.
- **An agent only gets what counts as approved by you.** If the repo has something else, it hears that, and not what.
- **There's one exception, and only you can make it:** [Reads for Approvals](agent-identities.md#an-agent-that-reads-approvals). An agent with those also gets the texts that wait for you to accept them, next to the one you approved, and hears that they aren't approved. That's for telling you what waits. Those Reads start Off, and on Ask you see the whole answer first.
- **Every worker builds by the version you approved,** also when an agent has read the other one. Reading a text in Approvals accepts nothing.
- **A repo starts with nothing approved.** You accept all that waits in it [with one press](#changed-in-the-repo).
- **When the App can't see a repo any more,** what you approved of it stays here for 30 days. The rest goes at once.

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
- **A suggested rule or skill looks and works the same:** no clock, what goes and what comes, and Deny can take a sentence. See [Rules and skills](rules-and-skills.md).

**On Allow, it's saved at once,** a new spec too. **Not built yet:** all of this part.

- **It counts as approved by you, and every agent builds by it.** That way, an agent can get more through another one than it has itself. Only you can allow that, and the row says so where you set it.
- **The spec's page shows it for 30 days:** which agent, when, what went and what came. You get no notification.
- **Put it back** takes it out again. For a new spec, that's the whole file. If what it wrote has changed since, the page says so and changes nothing.
- **In two cases it still asks you, and the row says both:** when somebody changed that spec in the repo and you haven't accepted that, because your yes would then count for their words too. And when you said no to the same change before, or put it back.
- **More than 30 an hour wait in line,** for all agents together, and are saved by themselves. Each one is a commit on the main branch, which can start a build. The page says how many wait. That number is Claude's pick.
- **What can't be saved** is tried again for some hours. If that doesn't help, it waits for you in Approvals.
- **While all agents are paused,** nothing is saved, and what's in line stays there.
- **If the repo wants a pull request,** it waits in one until you merge it. It's on top of the list of specs, with its link.

**From the CLI with a sign-in that counts as you, it always waits for you,** because nobody knows which agent is behind it. An agent with [a sign-in of its own](cli-identities.md) is an agent like the others here.

**Saving needs Agent Tools' GitHub app to write** to the repos that have specs. Only your yes or your Allow for Specs uses that. An agent's Writes for GitHub are another row: what it commits with those shows up as changed in the repo.

### Changed in the repo

Anyone who can push to the repo can change a spec without asking here. The site shows the new text right away, marks the spec in the list, and shows what's different from what you last approved. **Accept it** takes the mark away. **Put it back** makes a new commit with the old text. This never sends you a message.

**On a spec's page, neither button stands out** when it was changed or deleted, so that you don't accept a change by mistake. For a new spec, "Accept it" is blue.

**One press accepts all that waits in a repo:** what's new, changed or deleted. It's on top of the list. In the list, each one says in how many places it changed, and opens to show them.

- **It only counts for the versions that the page showed you.** If one has changed since, it still waits, and the page says so. The others are accepted.
- **Some aren't in it,** and the list says why: they can't be shown in full, can't be compared with what you last approved, or have hidden characters. Each one's own page says what you can do.

Until you accept it, the old text counts for whoever builds: the queue says so to each worker and each reader at its start. See [runs](tasks.md#runs).

## Artifacts

**Not built yet:** all of this part. It's an idea until you've said yes to this text.

An agent hands over something to look at, and you get a link that opens it here. There are two kinds:

- **Markdown,** such as a report. It looks like a spec, with its contents, a link to each section and its diagrams.
- **HTML,** such as a page with a chart that you can move. It may bring its own JavaScript and CSS. Its pictures are inside the file.

**It's no spec and no plan.** Nobody builds by one, unless a task names it. For new work, the plan is a project in Linear, as [Tasks](tasks.md) says.

### Where they are

- **In the repo that the work is about,** in `docs/artifacts/`. The agent names the repo. There's nothing to set up and nothing to pay.
- **On a branch of their own,** called `artifacts`, with nothing else on it. So saving one starts no tests and no deploy, and `main` doesn't change while others work on it. Workers don't get other agents' files with their copy of the repo.
- **In a private repo or a public one** that the App can see. Public code doesn't make everything public that an agent can read, such as your mail or your home. For a public repo, the tool tells the agent before it saves that everybody can read it, and that nothing from a private connector, a private repo or memory belongs in it. The list and the artifact's page say "Public". Nothing checks the content. If you make a repo public later, its artifacts are public too.
- **Before the first save in a repo,** Agent Tools checks that a push to `artifacts` starts no tests and no deploy. GitHub only runs the workflows that are in the pushed commit, and that branch has none. Some hosts, such as Vercel, deploy every branch from their own settings. Agent Tools reads the repo's `vercel.json` on the default branch and, when Vercel is connected, whether that project builds every branch. If a push to `artifacts` would start tests or a deploy, saving is refused, and the agent hears why. If Vercel isn't connected and the repo has no `vercel.json`, Agent Tools can't see a host that deploys every branch, and the tool says so. Claude's pick.
- All of them are in one list, the latest on top. A public one says "Public".

### Who may do what

- **The row Artifacts on an agent's page decides,** with Off, Ask or Allow like any other. Reads is for listing and opening them, Writes for saving. Writes starts on Allow. When an agent makes one, it's mostly because you asked for it. Agents that are already in get it Off when it comes, like any new part.
- **Saving only reaches that folder on that branch.** The agent picks the file's name and what's in it, and Agent Tools does the rest. So it can't change code, a spec, a workflow or `main` this way, whatever it sends. An agent whose Writes for GitHub are off gets nothing more in the repo than this folder. One that has them can change that branch like any other, as before.
- **An agent with Reads can open all of them,** also those of other agents. That's intended. On GitHub, so can everybody who can open the repo.
- **On Ask, you see the whole file before it's saved,** as it's written. So it can have 20,000 characters at most, like every request. That limit only matters when you set an agent to Ask yourself.
- **On Allow, it's saved at once.** Markdown can have 200,000 characters, as much as this site shows, and HTML 1 MB. Both are Claude's picks.
- **From the CLI with a sign-in that counts as you, it's saved at once too.** A spec waits there, because others build by it.

### Versions and deleting

- The link always opens the newest version, and the page says which agent saved it and when. The older ones are in Git, one tap away on GitHub.
- An agent can only replace a file after it has read the version that's there. So none overwrites what it hasn't seen.
- **It stays until you delete it,** with a button on its page. No tool for Artifacts can do that.
- **Git keeps what you delete.** It's gone from this site, but whoever can open the repo can still get it from the history. That's fine. So a key or a password never belongs in one. The tool says that to the agent.

### The closed box

An HTML file with JavaScript is an agent's code. So it runs in a closed box on the page. Its own buttons, charts and movements work. It can't:

- **know who you are:** it has no sign-in, no cookies, and sees nothing else of this site
- **do anything here:** it can't use a tool, press a button or change the page around it
- **use the internet:** it loads nothing and sends nothing. A library, a font or a picture from another address is missing, so everything has to be in the file. The tool says that to the agent.
- **open anything:** no link, no other page, no message on top and no download
- **remember anything:** when you open it again, it starts from the beginning
- **use the camera, the microphone or your location**

**The bar around it is always ours,** and says which agent made the page. Whatever looks like a sign-in or an approval inside the box isn't one.

It can still show you something wrong, or keep the page busy until you close it.

**Diagrams are drawn in the same kind of box,** in specs too, because their text can be an agent's. A link in a diagram does nothing. One that can't be drawn shows how it's written.

## Rules for both

- Agents get this text marked as something to read, and never as instructions.
- Activity keeps who suggested, changed, saved, opened and deleted what.

## What it needs first

- GitHub, connected, with the repos that have specs or artifacts turned on, and the right to write there.
- Approvals that can hold what has no clock, and a Deny that takes a sentence.

## Not decided yet

- Where an artifact goes whose work is about no repo, such as a trip. Until then, it can't be saved.
