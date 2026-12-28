# Specs and Artifacts

Two places for things to read that live longer than a chat.

| | Specs | Artifacts |
| --- | --- | --- |
| What it is | How a system works, in short | Something an agent made |
| Lives in | The repo of its system | Private Cloudflare R2 storage |
| Changes when | The system does, in the same pull request | An agent saves it again |
| Goes away | Never by itself | When you delete it |

On a phone, open Specs from Menu. Agents have individual tool permissions for specs and artifact storage.

## Specs

**Every markdown file in `docs/specs` of a repo that's on is a spec.** You turn a repo on once, on GitHub's page under Connectors: see [which repos they reach](agent-identities.md#which-repos-they-reach). There's nothing else to set up. The repo counts: the site only keeps a copy, for the search.

**A spec is the source of truth of its system:** a short text that says how it works. It lives next to the code and changes together with it. When the two differ, one of them is wrong, and that gets fixed.

- **What's on the repo's main branch counts,** for you and for every agent. There's no second version that you approved, and no list of changes to accept.
- **It's no contract and no stage of the work.** Nothing goes from an idea to a spec to a task. Work is in Linear, and your yes there is for [the text of a task](tasks.md#your-yes). The spec changes when that work changes the system.
- **What isn't built yet says so,** in its place in the text. The pull request that builds it takes those words out.

**Not built yet:** most of this. [Until then](#until-its-built) says what the site does today.

### Reading

- Specs opens with what needs your decision, then a grouped index of the specs on GitHub. Each row shows its purpose, last change, author and source check. Checked means the copy was verified against GitHub in the last 24 hours. Overdue means the check is older or couldn't finish. Search looks through the whole text and opens the right section. When you switch a repo off, its specs leave the index until you turn it on again.
- On a phone, a bar on top says which section you're in. Tap it for the contents.
- Every section has its own link, for a task or a message.
- **A diagram written in Mermaid is drawn,** in its place in the text. **Not built yet:** today you see how it's written.
- You can't type in a spec here. Ask an agent, or change the file in the repo.
- **An agent gets the same text as you:** the one on the main branch. If a change to it waits for you, the agent hears that, and not what. Only an agent that you let [read Approvals](agent-identities.md#an-agent-that-reads-approvals) sees the change there, next to the text on the main branch, and hears that it isn't approved. That's for telling you what waits: it still builds by the main branch. Those Reads start Off, and on Ask you see the whole answer first.
- **When the App can't see a repo any more,** its specs leave the list.

### How a change becomes true

**A change to a spec is true once it's merged into the main branch.** Until then, nobody builds by it. It gets there like any other work:

1. **It's in a pull request,** together with the code that it's about. One that only corrects the text can come alone.
2. **The builder checks it** against the code and the task. A spec that says something else than the code is wrong, and so is code that leaves its spec behind.
3. **The builder merges it after GitHub's checks pass.** How is in [Tasks](tasks.md#from-a-pull-request-to-the-main-branch). A change that comes from a chat or a suggestion goes the same way, though it's no task.

**That's the only way for an agent to change a spec.** Nothing saves one straight onto the main branch: no agent, no setting, and no button of yours. Agent Tools' own way past a repo's rules isn't used for specs.

### Who may change one

What counts is whether you asked for it, and whether Agent Tools can see that you did.

| | You asked: the agent is your proxy | Anything else: it counts as the agent's own idea |
| --- | --- | --- |
| **For example** | A task that you said yes to | A worker, a run or the queue finds that a spec should say something else. Or an agent says that you asked it in a chat |
| **What it may change** | What you asked for, and nothing more | Nothing by itself. It can suggest a change |
| **Your yes** | You gave it to the task's exact text | You give it in Approvals, for the exact change |
| **Then** | Second reader, checks, merge | Second reader, checks, your yes, merge |

**No agent widens on its own what others build by.** An agent can't tell well whether its change widens something, so every change that nobody asked for waits for you, a small one too. Claude's pick.

**In a task,** your yes to its text covers what that text asks for, and the words in the spec that describe it. Where the task leaves a detail open, the worker picks one and the spec says whose pick it is. Anything beyond the task is the worker's own idea: it doesn't belong in that pull request, and it still needs your approval. The worker can suggest it in a pull request of its own, and that one waits for you.

- **A task that you haven't said yes to makes nobody your proxy,** such as one that a worker added or the security check opened. You merge those yourself, as [Tasks](tasks.md#from-a-pull-request-to-the-main-branch) says, and the request shows what changes in a spec.

**In a chat, you're asked once more, with one press.** Agent Tools can't see what you said there, and an agent's word for it proves nothing, not even a quote of yours. So the exact change comes to you in Approvals, with a notification, and nothing is merged before your yes. The request shows what the agent says you asked for, as its own words. Claude's pick.

- **To let an agent go on without that press,** make it a task. Your yes to its text is one that Agent Tools has itself.
- **From the CLI with a sign-in that counts as you, it waits for you too,** because nobody knows which agent is behind it. An agent with [a sign-in of its own](cli-identities.md) is an agent like the others here.

**An agent's setting,** Off, Ask or Allow under Writes for Specs, only says whether it can suggest a change. It starts Off, and no preset that comes with Agent Tools has it on Allow.

- **On Allow,** it can open the pull request with its suggestion at once. The merge still waits for your yes, and the row says so where you set it.
- **On Ask,** you see the exact change before there's a pull request. Your yes then counts for the merge too, as long as the text stays the same.

**What this can't do:** whether a change stays inside its task is the builder's judgment. It's a model, and can be wrong.

### How you hear about it

**You hear about every change that you didn't ask for in a task, before it's merged.** It's an approval, with a notification from Agent Tools itself. Those are only for a question, an approval, something to test, or more access. So you hear nothing about a change that a task of yours asked for, and never that one is merged.

- **You see** the sentence that goes and the one that comes, with the changed words marked, and why the agent wants it. One tap shows them in the whole spec.
- **It comes when it's ready:** the pull request's checks passed. Only an agent on Ask asks before that. Either way, one press is enough. Claude's pick.
- **Approve** counts for exactly the text that you saw. If the pull request changes afterwards, you're asked again.
- **Deny** can take a sentence from you, which the agent reads. The pull request is closed.
- **It has no clock,** unlike other approvals. Waiting does no harm, and a good one shouldn't be lost overnight.
- **Two for the same paragraph** come as one request. You pick one, or deny both. The other agent hears that the text has changed.
- **If the paragraph changes on the main branch first,** it no longer fits. It leaves Approvals, and its agent can try again.
- **While all agents are paused,** nothing is merged.

**Rules and skills work differently:** there, only what you accepted reaches a run. See [Rules and skills](rules-and-skills.md).

### When somebody goes around this

**No agent may change a spec on the main branch without a pull request, passed checks, and your yes where it needs one.** That holds for one that uses your sign-in for GitHub too. If it happens anyway, it went around the review, and Agent Tools treats it as that. It's no other way to change a spec.

Agent Tools can't always stop it: GitHub takes a push or a merge from whoever has the rights. Two things make it harder: a rule on the repo that the main branch only changes through pull requests, and [sign-ins of their own](cli-identities.md) for agents on machines, in place of yours.

- **You're told at the next look,** with a notification. It's one question for each push or merge: "This spec was changed without review. Keep it, or take it back?" It shows what went and what came, and who GitHub says it was. It comes for your own changes by hand too, because GitHub can't tell you from an agent with your sign-in.
- **The main branch still counts meanwhile,** so that there's never a second version. But each worker hears at its start which spec has such a change and that you haven't answered yet. When its task depends on those words, it asks you first.  Claude's pick.
- **Keep it** is your yes to exactly that text.
- **Take it back** opens a pull request with the old words. Your press is your yes to it, and it goes through the checks and the merge like the rest. If the text has changed since, the page says so and changes nothing.

### What changed

**A spec's page shows its changes:** what went and what came, when, who made it, and how it got there: through a task of yours, with your yes in Approvals, or around the review. Each one links to its pull request, if it has one. **Take it back** is there too.

### Until it's built

These are the current rules while the rest of this design is in progress.

- **Accepted** opens the specs you last accepted. **Changes** lists proposed edits and changes found on GitHub separately from those texts. Open a change to compare lines in **Diff** or read the proposed Markdown in **Rendered**. On a phone, scroll back to the top or tap Search to reveal the filters.
- It keeps the text of each spec that you accepted last, and agents get that one. When the App can't see a repo any more, you can still read what you accepted of it for 30 days, and agents get none of it. When you turn a repo off and on again, what you had accepted still counts. The queue tells each worker and reader which specs differ in the repo. While it says so, they go by what it says.
- You accept what changed in the repo one by one. The first time a repo is read, you can accept its starting specs with one press. "Put it back" makes a commit on the main branch.
- **Propose a change** starts Off. When you turn it on, each `specs_propose_change` asks you to publish a GitHub draft. Only you can approve that publication. The agent supplies the numeric repository ID and path in `spec`, one exact paragraph in `before`, replacement Markdown in `after`, a reason in `why`, and `confirm` set to true. It can name a `section` for a repeated paragraph. An empty replacement removes the paragraph. For a new spec it omits `before` and supplies the full file. Existing files must match the version you accepted. The GitHub App needs permission to write contents and pull requests in that repository.
- **Each proposal gets its own draft**, even when two agents suggest changes to the same paragraph and you see one decision with two choices. Your first yes publishes the Markdown to GitHub, where other people can read it and checks can start. In the review, **Approve** marks that specific draft ready. Merge it separately on GitHub. A changed revision needs a fresh proposal. A review of a change already on the default branch or an older suggestion without a linked draft keeps its original workflow.
- **Request changes** posts the comments together as one GitHub review and leaves the proposal waiting. A queue worker can include its own active, already claimed `run` when submitting a proposal so it can hear about the review. An agent with permission for `specs_get_proposal` can poll with the returned `proposal` ID to see the status and links to reviews of its own draft. This tool starts Off and returns no other agent’s proposals or review text. As for other writes, a caller needs the corresponding Reads allowed to receive the full publication result.

All of that goes when this is built. Nobody builds the earlier plan any more, in which a change on Allow was saved at once and counted as approved by you.

## Artifacts

Agents with the individual tools enabled can list and read existing UTF-8 Markdown and HTML files in private storage. Both tools start Off. Artifacts are indexed under `artifacts/<owner user ID>/` in the provisioned bucket, with a single filename ending in `.md` or `.html`. The upload tool and the Artifacts page are planned separately.

### Read and share an existing artifact

- `artifacts_list` gives names in pages. `artifacts_get` gives the source text and the version for a file up to 1 MiB. With Reads on Ask, the owner sees the exact answer before releasing it, within the regular Approvals length limit.
- `artifacts_share` takes that version and a lifetime of 1 to 1,440 minutes. Each link starts with the owner's approval of the exact source text, within the same limit. The link downloads only those bytes. It stops serving them when they change, the link expires, or the link is revoked.
- `artifacts_revoke_share` takes the share ID. Agents can revoke their own links when given this tool. An owner machine sign-in can revoke any of the owner's links. The share ID is the approval request ID. Activity records the calls, and the share record keeps the revocation time.
- Both tools start Off. The download is an attachment. The R2 bucket stays private. Anyone holding an active link can download its artifact, so send it only to the intended recipients. The link can be retrieved by the requesting agent when Artifacts Reads is on Allow.

An agent hands over something to look at, and you get a link that opens it here. There are two kinds:

- **Markdown,** such as a report. It looks like a spec, with its contents, a link to each section and its diagrams.
- **HTML,** such as a page with a chart that you can move. It may bring its own JavaScript and CSS. Its pictures are inside the file.

**It's no spec and no plan.** Nobody builds by one, unless a task names it. For new work, the plan is a project in Linear, as [Tasks](tasks.md) says.

### Where they are

- The private Cloudflare R2 bucket `agent-tools-artifacts` holds artifacts. Specs stay in their repo.
- All artifacts are in one list, the latest on top.

### Provisioning storage credentials

`artifacts_provision_r2` starts Off for every agent, independently of the Artifacts Writes column. You can set it to Ask for an agent acting at your request. Each call needs your approval in Agent Tools. A machine CLI sign-in that counts as you cannot use it.

Turning on **Artifact token provisioning** adds two optional permissions to Cloudflare reconnect, **Account API Tokens Edit** and **Workers R2 Storage Bucket Item Edit**. The server uses the existing **Workers R2 Storage Read** permission to find the bucket. If Cloudflare refuses a requested permission before consent, the connector shows the OAuth error and any requested scope IDs Cloudflare names.

The browser that starts Cloudflare Connect can finish it across deployments for up to ten minutes. If Cloudflare stops responding, return to the connector page and press **Connect Cloudflare** again. A callback from an older attempt leaves the latest attempt available to finish.

The server uses the Cloudflare connector to create one Object Read & Write token for `agent-tools-artifacts`. It saves `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET` directly as write-only Secrets in the Vercel project `agent-tools`, for Production, Preview and Development. Agents never carry the secret values. Approvals and Activity show who asked, when, the bucket, and the variables' names, environments and lengths. The agent's result contains the variable names, environments and lengths when Artifacts Reads is on Allow. Otherwise the agent hears whether the call worked.

The call refuses if the variables already exist. If the write fails, it removes any variables from that attempt and checks whether it can revoke the original token. If a provider's response is lost or a run is interrupted, Agent Tools checks and retries cleanup before another run can create a token. See [Cloudflare setup](../setup.md#provision-artifact-storage).

The server seals a temporary recovery receipt. Both immediate rollback and scheduled cleanup can revoke a live token only if Cloudflare verifies the original value for that ID. The server clears the receipt once Vercel confirms the variables or Cloudflare confirms revocation. If the creation reply was lost, cleanup compares the account's tokens with the list sealed before creation. A new token that could belong to the attempt keeps cleanup pending for the owner even when its policy details are missing. For a known ID, cleanup checks its details as well as the list before concluding that it is gone. A saved original value must also be rejected by Cloudflare's verification endpoint.

### Who may do what

- **The row Artifacts on an agent's page decides,** with Off, Ask or Allow like any other. Reads is for listing and opening them, Writes for saving. Writes starts on Allow. When an agent makes one, it's mostly because you asked for it.
- **One switch turns it on for all agents that are already in.** It's on the page Artifacts. One press sets Reads and Writes to Allow for each of them, so you don't go through them one by one. Until you press it, they have it Off, like any new part. Afterwards you can still change each agent on its own page. Where the switch is, and that it sets both to Allow, are Claude's picks.
- **Saving only writes to private artifact storage.** The agent picks the file's name and what's in it.
- **An agent with Reads can open all of them,** also those of other agents.
- **On Ask, you see the whole file before it's saved,** as it's written. So it can have 20,000 characters at most, like every request. That limit only matters when you set an agent to Ask yourself.
- **On Allow, it's saved at once.** Markdown can have 200,000 characters, as much as this site shows, and HTML 1 MB. Both are Claude's picks.
- **From the CLI with a sign-in that counts as you, it's saved at once too.** A change to a spec is different, because others build by it: see [who may change one](#who-may-change-one).

### Versions and deleting

- The link always opens the newest version, and the page says which agent saved it and when.
- An agent can only replace a file after it has read the version that's there. So none overwrites what it hasn't seen.
- **It stays until you delete it,** with a button on its page. No tool for Artifacts can do that.
- **Keep keys and passwords out of artifacts.** The tool tells the agent that before saving.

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

- GitHub, connected, with the repos that have specs turned on, and the right to write there.
- Cloudflare and Vercel, connected for provisioning the private artifact bucket's credentials.
- Approvals that can hold what has no clock, and a Deny that takes a sentence.

## Not decided yet

- Where an artifact goes whose work is about no repo, such as a trip. Until then, it can't be saved.
