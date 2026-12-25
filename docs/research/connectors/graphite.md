# Graphite

10 tools today. They use 7 of the 54 commands that Graphite describes for its program `gt`, and one that it doesn't describe. Worth adding: **none** for now. Graphite stacks pull requests on top of each other, so that one can wait for the other.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 4:** List branches, Get branch, Check branch, Preview submit.

**Writes, 6,** with the careful words in brackets: Create branch, Track branch, Restack stack, Sync stack, Submit stack (Others see it), Merge stack (May go live).

**These aren't a connector.** They run on the machine that calls them, and start `gt` there. So they're not in the hosted app, there's no key, and Off, Ask and Allow don't apply to them. Nothing shows up under Activity either.

## What Graphite has beyond that

**How to read it:** "1 of 5" means that our tools use 1 of the 5 commands in that area.

| Area                                  | We use  | What it could do                                                                             | Pick                                                                                    |
| ------------------------------------- | ------- | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Looking at a stack**                | 1 of 5  | See each branch, what it's based on, and its pull request. Also: what it changes             | **Have it.** Complete                                                                   |
| **Making and changing a branch**      | 1 of 10 | Add one with what's ready. Also: change it, put two together, split one, rename or delete it | **Only if he uses it.** Plain Git does this too                                         |
| **The order of a stack**              | 2 of 8  | Put each branch on top of its parent again. Also: move one, lock one                         | **Only if he uses it.** Covers the usual                                                |
| **After a conflict, and taking back** | 0 of 3  | Go on or cancel after a conflict, undo the last step                                         | **Only if he uses it.** Our tool stops at a conflict, and says which command comes next |
| **With GitHub**                       | 3 of 4  | Open or update all pull requests, get what's new, merge. Also: get somebody else's stack     | **Have it.** Merging can go live                                                        |
| **Moving around**                     | 0 of 5  | Switch to another branch                                                                     | **Better not.** `git switch` does it                                                    |
| **Passed on to Git**                  | 0 of 5  | The same as in Git                                                                           | **Better not.** An agent uses Git itself                                                |
| **Signing in and setting up**         | 0 of 7  | Sign in, set a repo up, change settings                                                      | **Never.** Signing in takes his key. Setting a repo up happens once                     |
| **For people at a screen**            | 0 of 7  | Open a page, read the guide, write to the makers                                             | **Better not.** Nothing in it for an agent                                              |

## What I'd add

**Why nothing:** a runner that can use these can also type `gt` itself, so one more tool takes nothing off him. `gt` isn't installed on the machine where this was written, which is also where the queue runs its workers. None of the decisions or specs mention Graphite.

**Graphite has tools for agents too:** [`gt mcp`](https://graphite.com/docs/gt-mcp), which is a beta. They run on that machine as well, so our rules don't hold there either.

**If he wants stacks for runners:** the first step is `gt` and its sign-in on that machine, and that's his to decide. With that sign-in, a worker can merge a stack without asking him. So it should wait until workers have sign-ins of their own, [step 5](../../roadmap.md#by-hand-in-this-order).

## What would help runners most

Nothing here. For runners, GitHub's tools do the work.

## How this was counted

- **Our side:** a script looked in our code for each `gt` command. The one that Graphite doesn't describe is `gt state`.
- **Graphite's side:** I found no public description of its API. So a script counted the commands in [the reference of its program](https://graphite.com/docs/command-reference), as it was on December 25, 2026: 54. Its newest version is 1.8.7. The list may have gaps, as `gt state` and `gt mcp` show, and what only Graphite's site can do isn't in it.
