# Linear

34 tools today. They use 34 of the 517 questions and changes in the API. Worth adding: **8 tools,** 4 that look and 4 that change something. Linear is covered well. The gaps are around files.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 17:** Get summary, List my issues, List issues, Search issues, Get issue, List issue history, List comments, List projects, Get project, List project updates, List documents, Get document, List cycles, List teams, List states, List labels, List people.

**Writes, 17,** with the careful words in brackets: Create issue, Update issue, Archive issue, Restore issue, Delete issue (Deletes), Link issues, Unlink issues (Deletes a link), Attach link, Comment on issue, Update comment (Can't be undone), Create project, Update project, Create project update (Sends to other people), Create document, Update document, Delete document (Deletes), Create label.

## What the API has beyond that

**How to read it:** "1 of 29" means that our tools use 1 of the 29 calls in that area.

| Area                                        | We use   | What it could do                                                                                                                              | Pick                                                                                    |
| ------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| **Links and files on issues**               | 1 of 29  | Put a link on an issue. New: see its links, find the issue for a pull request or a branch, put a picture on one. Also: delete a file for good | **Add.** Not deleting files: that can't be undone                                       |
| **Issues**                                  | 10 of 27 | Find, make, change, link, archive and delete. New: make several at once. Also: change many at once, share one with somebody outside           | **Add.** Only the making. A wrong change to many issues is hard to take back one by one |
| **Search in everything**                    | 0 of 3   | New: search issues, projects and documents together, by what is meant                                                                         | **Add.** A runner finds out whether something is known already, also under other words  |
| **Comments**                                | 3 of 13  | Read, write, change. New: mark a thread as done, or open it again. Also: delete one, react                                                    | **Add.** Only marking as done. Deleting is left out on purpose                          |
| **Documents**                               | 5 of 11  | Find, read, write, delete. New: bring back a deleted one. Also: share one                                                                     | **Add.** A tool can delete a document today, but none brings it back                    |
| **Projects and their updates**              | 6 of 24  | Find, make, change, post an update. Also: delete one, say which comes first                                                                   | **Have it.** Each plan is a project, so deleting one stays his                          |
| **Milestones**                              | 0 of 6   | Make and move milestones                                                                                                                      | **Only if he uses it.** Left out on purpose so far                                      |
| **Cycles**                                  | 1 of 7   | See them. Also: make, move and end them                                                                                                       | **Only if he uses it.** Left out on purpose so far                                      |
| **Labels**                                  | 2 of 14  | See them, make one for issues. Also: rename, merge or delete one                                                                              | **Have it.** Renaming or merging the label for ideas would confuse the queue            |
| **Teams, states and people**                | 6 of 13  | See them                                                                                                                                      | **Have it.** Complete for reading                                                       |
| **Changing teams, states and people**       | 0 of 40  | Make a team, add states, remove a person                                                                                                      | **Better not.** The queue goes by the states. People: never, it can lock him out        |
| **His inbox and reminders**                 | 0 of 21  | Read what Linear told him, mark it as read                                                                                                    | **Only if he uses it.** Agent Tools has its own notifications                           |
| **Goals above projects**                    | 0 of 46  | Initiatives, and their updates                                                                                                                | **Only if he uses it.** Nothing in our docs uses them                                   |
| **Releases**                                | 0 of 40  | Note which issue went out with which version                                                                                                  | **Only if he uses it.** GitHub has the releases                                         |
| **Linear's own agents, and what they cost** | 0 of 19  | Start Linear's agent on an issue, see what it costs                                                                                           | **Better not.** Would be a second queue, and can cost money                             |
| **Views, favorites, templates**             | 0 of 39  | Save filters, pin pages, make templates                                                                                                       | **Only if he uses it.** That's how he sees Linear, and nothing a runner needs           |
| **Customers**                               | 0 of 35  | Who asked for what                                                                                                                            | **Only if he uses it.** Made for companies with customers                               |
| **Bring in and take out in bulk**           | 0 of 17  | Bring in issues from Jira, GitHub or a table                                                                                                  | **Better not.** Hundreds of issues at once                                              |
| **Connections to other services**           | 0 of 62  | Connect GitHub, Slack and others, and set what they do                                                                                        | **Never.** Lets another service in. It can also change when an issue counts as done     |
| **Keys, apps and web hooks**                | 0 of 15  | Make apps and their keys, send events elsewhere                                                                                               | **Never.** It hands out keys, and sends events to any address                           |
| **The workspace, sign-ins and invitations** | 0 of 36  | Delete the workspace, invite people, end sign-ins                                                                                             | **Never.** Can lock him out or lose everything                                          |

**Files** aren't among these calls: Linear keeps them at an address of its own, and [opens them with the same sign-in](https://linear.app/developers/file-storage-authentication).

## What I'd add

| Tool                                                     | Column | Careful words | Needs   |
| -------------------------------------------------------- | ------ | ------------- | ------- |
| Get a picture or file from an issue, comment or document | Reads  | none          | nothing |
| List the links on an issue                               | Reads  | none          | nothing |
| Find the issue for a pull request or branch              | Reads  | none          | nothing |
| Search everything by what is meant                       | Reads  | none          | nothing |
| Make several issues at once                              | Writes | none          | nothing |
| Put a picture or file on an issue                        | Writes | none          | nothing |
| Mark a comment thread as done, or open it again          | Writes | none          | nothing |
| Bring back a deleted document                            | Writes | none          | nothing |

**When:** Tools that only look can come now. What changes something comes once workers have sign-ins of their own, [step 5](../../roadmap.md#by-hand-in-this-order). That's in [the decisions](../../decisions.md#december-25-2026), as Claude's pick.

**Rights:** none of this needs a new one. He gave read and write for the whole workspace.

**What to know:** Linear's Writes are on **Allow** for a new agent. So a new tool there runs without asking from its first day.

**Left out on purpose before,** says [our setup guide](../../setup.md#linear): cycles, milestones, uploading files, and deleting comments and labels. I'd only change that for uploading files.

## The five that would help runners most

|     | Tool                                            | Without it                                                                                                                                                  |
| --- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Get a picture or file from an issue**         | He pastes a screenshot into an issue. The runner sees a link and can't open it, because Linear wants a sign-in for files. So he has to describe the picture |
| 2   | **Make several issues at once**                 | A plan becomes one call for each task. If the fifth one fails, four are there already, and somebody has to clean up. At once, it's all or none              |
| 3   | **Find the issue for a pull request or branch** | The runner has to guess it from the name, or ask                                                                                                            |
| 4   | **Search everything by what is meant**          | The same thing gets reported twice under other words, and somebody has to merge the two                                                                     |
| 5   | **Put a picture or file on an issue**           | A runner can only describe what it saw. He opens the site to look himself                                                                                   |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script ran each of the 34 tools in our own tests, against the pretend Linear, and wrote down what each one asked for.
- **Linear's side:** its GraphQL schema from the public repo of its SDK, as it was on December 17, 2026. It counts the first level only: 166 questions, without one that's a dummy, and 351 changes. Two of the changes are marked as old.
