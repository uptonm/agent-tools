# Specs and Artifacts

Two places for things to read that live longer than a chat.

| | Specs | Artifacts |
| --- | --- | --- |
| What it is | How a system works, in short | Something an agent made |
| Lives in | The repo of its system | The repo that its work is about |
| Changes when | The system does, in the same pull request | An agent saves it again |
| Goes away | Never by itself | When you delete it |

Both are rows on an agent's page, with Reads and Writes like a connector. On a phone, both are under More.

## Specs

**Every markdown file in `docs/specs` of a repo that's on is a spec.** You turn a repo on once, on GitHub's page under Connectors: see [which repos they reach](agent-identities.md#which-repos-they-reach). There's nothing else to set up. The repo counts: the site only keeps a copy, for the search.

**A spec is the source of truth of its system:** a short text that says how it works. It lives next to the code and changes together with it. When the two differ, one of them is wrong, and that gets fixed.

- **What's on the repo's main branch counts,** for you and for every agent. There's no second version that you approved, and no list of changes to accept.
- **It's no contract and no stage of the work.** Nothing goes from an idea to a spec to a task. Work is in Linear, and your yes there is for [the text of a task](tasks.md#your-yes). The spec changes when that work changes the system.
- **What isn't built yet says so,** in its place in the text. The pull request that builds it takes those words out.

**Not built yet:** most of this. [Until then](#until-its-built) says what the site does today.

### Reading

- All repos that are on are in one list. When you turn one off, its specs leave the list, and they come back when you turn it on again. What waits for you is on top, then the latest change. Search looks through the whole text and opens the right section.
- On a phone, a bar on top says which section you're in. Tap it for the contents.
- Every section has its own link, for a task or a message.
- **A diagram written in Mermaid is drawn,** in its place in the text. **Not built yet:** today you see how it's written.
- You can't type in a spec here. Ask an agent, or change the file in the repo.
- **An agent gets the same text as you:** the one on the main branch. If a change to it waits for you, the agent hears that, and not what.
- **When the App can't see a repo any more,** its specs leave the list.

### How a change becomes true

**A change to a spec is true once it's merged into the main branch.** Until then, nobody builds by it. It gets there like any other work:

1. **It's in a pull request,** together with the code that it's about. One that only corrects the text can come alone.
2. **A second reader reads it,** next to the code and the task. A spec that says something else than the code is wrong, and so is code that leaves its spec behind.
3. **GitHub's checks pass, and the queue merges it.** How is in [Tasks](tasks.md#from-a-pull-request-to-the-main-branch). A change that comes from a chat or a suggestion goes the same way, though it's no task.

**Nothing saves a spec straight onto the main branch:** no agent, no setting, and no button of yours. Agent Tools' own way past a repo's rules isn't used for specs.

### Who may change one

What counts is whether you asked for it.

| | You asked: the agent is your proxy | Nobody asked: the agent decided it on its own |
| --- | --- | --- |
| **For example** | A task that you said yes to, or "change the spec so that…" in a chat | A worker, a second reader, a run or the queue finds that a spec should say something else |
| **What it may change** | What you asked for, and nothing more | Nothing by itself. It can suggest a change |
| **Your yes** | You gave it when you asked | You give it in Approvals, for the exact words |
| **Then** | Second reader, checks, merge | Second reader, checks, merge |

**No agent widens on its own what others build by.** An agent can't tell well whether its change widens something, so every change that nobody asked for waits for you, a small one too. Claude's pick.

**In a task,** your yes to its text covers what that text asks for, and the words in the spec that describe it. Where the task leaves a detail open, the worker picks one and the spec says whose pick it is. Anything beyond the task is the worker's own idea: it doesn't belong in that pull request, and the second reader sends it back. The worker can suggest it in a pull request of its own, and that one waits for you.

- **A task that you haven't said yes to makes nobody your proxy,** such as one that a worker added or the security check opened. You merge those yourself, as [Tasks](tasks.md#from-a-pull-request-to-the-main-branch) says, and the request shows what changes in a spec.

**In a chat,** the agent's setting decides, Off, Ask or Allow, under Writes for Specs. It starts Off, and no preset that comes with Agent Tools has it on Allow.

- **On Ask,** each change waits for you in Approvals, also when you asked for it.
- **On Allow, it may act as your proxy.** It has to give your own words that asked for the change. They stand in the pull request, and the second reader checks that the change does that and no more. Without them, the change waits for you. Claude's pick.
- **Allow is never your yes to what an agent thinks of by itself.** The row says so where you set it.
- **Workers, second readers and runs can't use this way.** Agent Tools started them, so it knows that you didn't ask them in a chat.
- **From the CLI, a change waits for you,** except in a task that you said yes to. Nobody knows yet which agent is behind the CLI. That ends when [agents on machines have sign-ins of their own](cli-identities.md).

**What this can't do:** Agent Tools can't check what you said in a chat somewhere else. So on Allow, an agent can claim that you asked. The pull request and the spec's page then say "not checked by Agent Tools". And whether a change stays inside its task is the second reader's judgment. It's a model, and can be wrong.

### How you hear about it

**You hear about every change that an agent decided on its own, before it's true.** It's an approval, with a notification from Agent Tools itself. Those are only for a question, an approval, something to test, or more access. So you hear nothing about a change that you asked for, unless you set that agent to Ask, and never that one is merged.

- **You see** the sentence that goes and the one that comes, with the changed words marked, and why the agent wants it. One tap shows them in the whole spec.
- **It comes when it's ready:** the second reader found it fine and the checks passed. So one press is enough. Claude's pick.
- **Approve** counts for exactly the text that you saw, and the queue merges that. If the pull request changes afterwards, you're asked again.
- **Deny** can take a sentence from you, which the agent reads. The pull request is closed.
- **It has no clock,** unlike other approvals. Waiting does no harm, and a good one shouldn't be lost overnight.
- **Two for the same paragraph** come as one request. You pick one, or deny both. The other agent hears that the text has changed.
- **If the paragraph changes on the main branch first,** it no longer fits. It leaves Approvals, and its agent can try again.
- **While all agents are paused,** nothing is merged.

**Rules and skills work differently:** there, only what you accepted reaches a run. See [Rules and skills](rules-and-skills.md).

### Changed past Agent Tools

Anyone who can merge or push to the main branch can change a spec without asking here: you, or an agent that uses your sign-in for GitHub. **It's true all the same,** because the repo counts.

- **If Agent Tools knows no yes of yours for it, you get one question:** keep it, or take it back? It's one for each pull request or push, however many specs it changed. Until you answer, the text on the main branch counts. Claude's pick.
- **A spec's page shows its changes:** what went and what came, when, who made it, and whether you asked for it, approved it, or neither is known. Each one links to its pull request.
- **Take it back** opens a pull request with the old words. Your press is your yes to it, and it goes through the second reader, the checks and the merge like the rest. If the text has changed since, the page says so and changes nothing.

### Until it's built

The site still works the way it did before this text:

- It keeps the text of each spec that you accepted last, and agents get that one. When the App can't see a repo any more, you can still read what you accepted of it for 30 days, and agents get none of it. When you turn a repo off and on again, what you had accepted still counts. The queue tells each worker and reader which specs differ in the repo. While it says so, they go by what it says.
- You accept what changed in the repo, one by one or a whole repo with one press. "Put it back" makes a commit on the main branch.
- No tool lets an agent suggest or save a change to a spec. So agents change specs in their pull requests, and you get no approval for it.

All of that goes when this is built. Nobody builds the earlier plan any more, in which a change on Allow was saved at once and counted as approved by you.

## Artifacts

**Not built yet:** all of this part.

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

- **The row Artifacts on an agent's page decides,** with Off, Ask or Allow like any other. Reads is for listing and opening them, Writes for saving. Writes starts on Allow. When an agent makes one, it's mostly because you asked for it.
- **One switch turns it on for all agents that are already in.** It's on the page Artifacts. One press sets Reads and Writes to Allow for each of them, so you don't go through them one by one. Until you press it, they have it Off, like any new part. Afterwards you can still change each agent on its own page. Where the switch is, and that it sets both to Allow, are Claude's picks.
- **Saving only reaches that folder on that branch.** The agent picks the file's name and what's in it, and Agent Tools does the rest. So it can't change code, a spec, a workflow or `main` this way, whatever it sends. An agent whose Writes for GitHub are off gets nothing more in the repo than this folder. One that has them can change that branch like any other, as before.
- **An agent with Reads can open all of them,** also those of other agents. That's intended. On GitHub, so can everybody who can open the repo.
- **On Ask, you see the whole file before it's saved,** as it's written. So it can have 20,000 characters at most, like every request. That limit only matters when you set an agent to Ask yourself.
- **On Allow, it's saved at once.** Markdown can have 200,000 characters, as much as this site shows, and HTML 1 MB. Both are Claude's picks.
- **From the CLI, it's saved at once too,** because the CLI counts as you. A change to a spec is different, because others build by it: see [who may change one](#who-may-change-one).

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
- Activity keeps who suggested, changed, approved, saved, opened and deleted what.

## What it needs first

- GitHub, connected, with the repos that have specs or artifacts turned on, and the right to write there.
- Approvals that can hold what has no clock, and a Deny that takes a sentence.

## Not decided yet

- Where an artifact goes whose work is about no repo, such as a trip. Until then, it can't be saved.
