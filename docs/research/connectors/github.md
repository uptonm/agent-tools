# GitHub

44 tools today. They use 46 of the 1,307 calls in GitHub's API. Worth adding: **18 tools,** 9 that look and 9 that change something. Only one of them needs a right that Mike hasn't given.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 26:** Get summary, List repos, Get repo, List branches, List tags, List commits, Get commit, List files, Get file, Search code, List pull requests, Get pull request, Get pull request checks, List pull request files, Get pull request diff, List pull request reviews, List pull request threads, List issues, Get issue, List comments, List labels, List workflows, List runs, Get run, Get run log, List releases.

**Writes, 18,** with the careful words in brackets: Create issue, Update issue, Comment on issue (Sends to other people), Label issue, Assign issue (Tells other people), Create pull request, Update pull request, Comment on pull request (Sends to other people), Review pull request (Sends to other people), Merge pull request (May go live), Create branch, Write file to a branch, Write file to the default branch (May go live), Create release (Goes out to others), Delete branch (Deletes), Start workflow (May go live), Rerun workflow (May go live), Cancel workflow (Stops what's running).

Some reads use GitHub's second way in too, GraphQL: 10 ready-made questions, such as "a pull request with its reviews". The queue also merges and takes back pull requests by itself. That's code of the site and no tool.

## What GitHub could do beyond that

**How to read it:** "10 of 35" means that our tools use 10 of the 35 calls in that area.

| Area | We use | What it could do | Pick |
| --- | --- | --- | --- |
| **Builds** | 10 of 35 | See why a run failed, start one, rerun or stop it. New: see the files that a build saved, such as screenshots, and rerun a single job. Also: turn a workflow off, delete a run or its log | **Add.** The files and the single job. Not turning workflows off: that switches off the checks. Not approving a waiting deploy: that yes is his |
| **Build caches, and what waits in line** | 0 of 21 | List and clear caches, see which run blocks another | **Only if he uses it.** A broken cache is rare |
| **Values for builds** | 0 of 84 | List, set and delete the secrets and variables that builds get | **Better not.** Needs new rights. Whoever swaps such a key decides what a deploy uses |
| **Machines for builds, and rules for them** | 0 of 104 | Add and remove own build machines, say what Actions may do | **Never.** Needs Administration, which could also turn off the rule for `main`. It hands out keys for machines |
| **Checks** | 0 of 18 | New: read the lines that a check complains about. Also: report a check as passed | **Add.** Only the reading. Reporting one never: the queue merges on checks, and an agent could fake them |
| **Pull requests** | 6 of 41 | Open, change, review and merge. New: comment on a line, answer a comment there, bring in the newest `main`. Also: dismiss a review | **Add.** Not dismissing: all agents write as the same App, so one could clear another's no |
| **Issues, comments and labels** | 11 of 48 | Open, change, comment, label, assign. New: make a label. Also: edit or delete comments, lock, see the history | **Add.** Only the label. An agent could rewrite another agent's comment |
| **Milestones, sub-issues and what blocks what** | 0 of 18 | Plan work in GitHub | **Only if he uses it.** He plans in Linear |
| **Code, branches and tags** | 10 of 36 | Read and write files, make branches. New: compare two versions, find the pull request that brought a commit. Also: move a branch to another commit | **Add.** Only the reading. Runners write with git. Moving a branch can lose commits |
| **What a branch asks for** | 1 of 1 | New: read the rules of a branch | **Add.** A runner then knows why GitHub refuses. Our code asks this already, but no tool shows it |
| **The rules themselves** | 0 of 49 | Change or remove what protects `main` | **Never.** It protects what goes live. Needs Administration |
| **Releases** | 3 of 13 | List and publish. New: change one, or publish a draft. Also: delete one, add files | **Add.** Only the change. The CLI's files come from our own build |
| **Who gets into a repo** | 0 of 27 | Invite people, add keys and webhooks | **Never.** Lets somebody in, or sends the code elsewhere |
| **Make a new repo** | 0 of 4 | Make an empty one, one from a template, or a copy | **Only if he uses it.** Needs a new right, Repository creation. It's rare, and a new repo starts switched off for Agent Tools anyway |
| **Find and read repos** | 1 of 22 | List repos, see their languages, topics and contributors | **Have it.** What's missing is in the files |
| **A repo's settings** | 0 of 18 | Rename, make public, hand over, delete, send an event | **Never.** Deleting a repo or showing it to everybody can't be undone. Nearly all of it needs Administration |
| **Deployments and environments** | 0 of 18 | See what went live where, set up environments | **Only if he uses it.** The Vercel connector shows it. Most of it needs new rights |
| **GitHub Pages** | 0 of 12 | Put a site online from a repo | **Only if he uses it.** His sites are on Vercel. It would be public |
| **Numbers about a repo** | 0 of 9 | Commits per week, visitors | **Only if he uses it.** Helps nobody build |
| **Packages with known problems** | 0 of 10 | New: list GitHub's warnings for a repo, look up known problems of any package. Also: dismiss a warning, start an update | **Add.** Only the reading. Security triage is the first run on the list. Needs one new right, to read Dependabot alerts. Dismissing hides a problem |
| **Problems in the code, and leaked keys** | 0 of 78 | List what GitHub's scanners found | **Only if he uses it.** In a private repo, they need a paid extra on a Team or Enterprise plan. The answers for leaked keys hold the key, so a tool has to leave it out |
| **Private reports of security problems, list of parts, proof of origin** | 0 of 27 | Write a security notice, export the list of all packages | **Only if he uses it.** It's for public projects |
| **Search** | 1 of 7 | Search code. New: search issues and pull requests, also in public repos of others | **Add.** A runner finds out whether a bug in a package is known |
| **Merging by GitHub's own agent** | 0 of 3 | Let GitHub merge when it thinks it's ready | **Never.** It would get around the queue's second reader |
| **GitHub's own agents, Copilot** | 0 of 100 | Start Copilot on a task, let it review, see its use | **Better not.** Can cost money, and would be a second queue next to ours |
| **Codespaces** | 0 of 48 | Start a computer in GitHub's cloud | **Better not.** Can cost money. Runners have Boris |
| **Packages** | 0 of 33 | List and delete published packages | **Only if he uses it.** GitHub gives Apps no way to the 27 calls for packages |
| **Projects** | 0 of 26 | GitHub's own boards | **Only if he uses it.** He plans in Linear |
| **Gists** | 0 of 20 | Put a snippet online | **Never.** Anyone with the link reads it. Apps can't do it either |
| **Stars, thumbs, notifications** | 0 of 49 | React to a comment, read his notifications | **Better not.** Helps nobody build. His notifications aren't open to Apps |
| **His own account** | 0 of 71 | Profile, mail addresses, SSH keys, who's blocked | **Never.** A new SSH key lets somebody in |
| **Costs** | 0 of 13 | See how many build minutes are used up | **Only if he uses it.** Would help the queue, but GitHub only shows it to him after a sign-in of his own, not to our App |
| **Organizations and teams** | 0 of 190 | Members, roles, rules for a whole company | **Only if he uses it.** He has no organization for his repos. If he makes one, this gets looked at again. Members and roles stay his |
| **The App itself, and its keys** | 3 of 38 | Where it's installed, its short-lived keys | **Never.** Our code uses two of them to sign in. No tool shows a key |
| **Small helpers** | 0 of 16 | Texts of licenses, lists of emojis | **Better not.** A runner knows these |

**GraphQL** has 286 more changes. Most are the same things again. Three on our list only exist there: marking a draft as ready, resolving a comment on code, and taking back a merged pull request. Also only there: discussions, sponsors, the merge queue, and merging by itself once checks pass. That last one is *Better not*: the rule for `main` asks for no passed checks, so it would merge at once.

## What I'd add

| Tool | Column | Careful words | Needs |
| --- | --- | --- | --- |
| List vulnerable packages of a repo | Reads | none | **New right:** Dependabot alerts, read |
| Look up known problems of a package | Reads | none | nothing |
| List what a check complains about, line by line | Reads | none | nothing |
| List the files that a build saved | Reads | none | nothing |
| Get one of these files, up to 3 MB | Reads | none | nothing |
| Compare two branches, tags or commits | Reads | none | nothing |
| Find the pull request that brought a commit | Reads | none | nothing |
| See what a branch asks for | Reads | none | nothing |
| Search issues and pull requests, also public ones | Reads | none | nothing |
| Mark a draft as ready, or back | Writes | Tells other people | nothing |
| Bring the newest `main` into a pull request | Writes | none | one try, see below |
| Comment on a line of code | Writes | Sends to other people | nothing |
| Answer a comment on a line of code | Writes | Sends to other people | one try, see below |
| Mark such a comment as resolved, or open it again | Writes | none | one try, see below |
| Open a pull request that takes back a merged one | Writes | none | nothing |
| Rerun one job | Writes | May go live | nothing |
| Change a release, or publish a draft | Writes | Goes out to others | nothing |
| Make a label | Writes | none | nothing |

**Rights:** of all 1,307 calls, GitHub allows our App 274 with the rights that Mike has given. For the new one, he adds **Dependabot alerts** on **Read-only** in the App's settings, and accepts it on the installation. The alerts also have to be on for that repo.

**One try first:** for bringing in `main` and for answering on a line, GitHub's two lists disagree about whether an App may do it. For resolving, GitHub doesn't say which right it takes. `uptonm/agent-tools-test` is the place to find out.

## The five that would help runners most

| | Tool | Without it |
| --- | --- | --- |
| 1 | **Mark a draft as ready** | An agent can open a draft, but nothing of ours can end that, and our tool for merging refuses drafts. Mike has to press "Ready for review" on GitHub |
| 2 | **Answer and resolve comments on code** | A runner can read them and fix the code. Answering and closing them is left to him |
| 3 | **List vulnerable packages** | He has to look at each repo's Security page. Security triage, the first run on the list, needs this |
| 4 | **Get the files that a build saved** | When the reason for a failed test is in a picture, he has to open the run, download a ZIP file and pass it on |
| 5 | **Bring the newest `main` into a pull request** | He presses "Update branch", or a runner checks the branch out just for that |

**Today, runners on T3 Code's machine can still do much of this** with his own GitHub sign-in there. That goes away with step 5 of [the roadmap](../../roadmap.md), and then only our tools are left.

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script ran each of the 44 tools in our own tests, against the pretend GitHub, and wrote down every call. It then looked each one up in GitHub's description.
- **GitHub's side:** its OpenAPI description, version 1.1.4, one count for each path and method. The rights are from the list behind GitHub's docs, for API version 2022-11-28. On 33 calls the two disagree about Apps.
- **What the paid scanners need** is from GitHub's pages about [security features](https://docs.github.com/en/code-security/getting-started/github-security-features). They don't name GitHub Pro, so it follows from "Team or Enterprise".
