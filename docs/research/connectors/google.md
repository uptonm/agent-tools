# Google

55 tools today. They use 54 of the 269 calls in the API. Worth adding: **4 tools,** 1 that looks and 3 that change something. **This one helps his assistants, and hardly any runner:** he decided that workers get none of his mail and files.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

### Gmail, 24 tools

**Reads, 11:** List messages, Get message, Count messages, List threads, Get thread, List drafts, Get draft, List labels, Get label, List filters, Get profile.

**Writes, 13,** with the careful words in brackets: Modify messages (Many mails at once), Trash messages (Deletes after 30 days), Untrash messages (Many mails at once), Create label, Delete label (Can't be undone), Create filter (Can throw mail away), Delete filter (Can't be undone), Create draft, Update draft (Replaces what's there), Send draft (Sends to other people), Send message (Sends to other people), Reply to a mail (Sends to other people), Forward a mail (Sends to other people).

### Calendar, 10 tools

**Reads, 5:** Get agenda, List events, Get event, List calendars, Get free busy.

**Writes, 5,** with the careful words in brackets: Create event (Others may see it), Create meeting (Sends to other people), Update event (Sends to other people), Delete event (Deletes), Answer an invitation (Sends to other people).

### Drive, with Docs and Sheets, 21 tools

**Reads, 8:** List files, List folders, List shared drives, Get file, Download file, Export file, Read sheet, List file access.

**Writes, 13,** with the careful words in brackets: Upload file, Create folder, Create doc, Create sheet, Rename file (Others may see it), Copy file, Move file (Changes who sees it), Trash file (Deletes after 30 days), Share file (Shares with other people), Add to a Drive doc (Others may see it), Replace text in a Drive doc (Replaces what's there), Append rows (Others may see it), Write cells (Replaces what's there).

## What the API has beyond that

**How to read it:** "3 of 6" means that our tools use 3 of the 6 calls in that area.

| Area                                                | We use   | What it could do                                                                                                                        | Pick                                                                                                                             |
| --------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| **Gmail: attachments**                              | 0 of 1   | New: get a file out of a mail                                                                                                           | **Add.** Today an agent sees that there is one, and can't open it                                                                |
| **Gmail: rules for all mail**                       | 3 of 6   | See, make and delete filters                                                                                                            | **Have it.** Covers the usual                                                                                                    |
| **Gmail: who else gets the mail**                   | 0 of 26  | Send all mail on, let somebody else read it, write under another address                                                                | **Never.** Lets somebody into the mail. Google wants a bigger right for most of it                                               |
| **Gmail: keys for encrypted mail**                  | 0 of 11  | Upload and delete keys                                                                                                                  | **Never.** It handles private keys, and is for companies                                                                         |
| **Gmail: away message and language**                | 0 of 4   | Turn an answer for holidays on and off                                                                                                  | **Only if he uses it.** It writes to everybody who writes to him                                                                 |
| **Gmail: delete for good**                          | 0 of 3   | Delete mail without the trash                                                                                                           | **Never.** Can't be undone. Needs a bigger right                                                                                 |
| **Gmail: mail, drafts and labels**                  | 22 of 58 | Find, read, sort, write, send, answer, trash. New: delete a draft. Also: mark as spam, rename a label, put a mail in without sending it | **Add.** Only the draft. An agent can write one, and nobody but him can clear it away                                            |
| **Calendar: who sees it**                           | 0 of 7   | Share a calendar, or end that                                                                                                           | **Never.** Shows his days to others. Needs a bigger right                                                                        |
| **Calendar: calendars themselves**                  | 0 of 18  | Make, empty and delete a calendar, hear about changes                                                                                   | **Only if he uses it.** Nearly all of it needs a bigger right                                                                    |
| **Calendar: events**                                | 11 of 22 | See, plan, change, answer, find a free time. Also: move one to another calendar                                                         | **Have it.** Covers the usual                                                                                                    |
| **Drive: comments**                                 | 0 of 13  | Read comments in a document, answer them, mark them as done                                                                             | **Only if he uses it.** His specs are in repos, not in Drive. The right is there                                                 |
| **Drive: earlier versions**                         | 0 of 6   | See who changed a file when, get an old version                                                                                         | **Only if he uses it.** Drive's own page shows it better                                                                         |
| **Drive: who may open a file**                      | 2 of 11  | See it, share with one person. New: end that again. Also: hand a file over to somebody                                                  | **Add.** Only the ending. Sharing works today, and only he can take it back                                                      |
| **Drive: delete for good**                          | 0 of 4   | Delete a file, or everything in the trash                                                                                               | **Never.** Can't be undone                                                                                                       |
| **Drive: files and folders**                        | 9 of 21  | Find, read, add, copy, move, rename, trash. New: take one out of the trash. Also: labels for companies                                  | **Add.** Only that one. A tool can put a file there today, and none brings it back                                               |
| **Drive: for companies, and hearing about changes** | 1 of 27  | Shared drives, approvals, watching for changes                                                                                          | **Only if he uses it.** Only accounts of a company or school have shared drives                                                  |
| **Docs**                                            | 2 of 5   | Read, add at the end, replace a text. Also: tables, pictures, headings, comments                                                        | **Have it.** Changing a document has 53 kinds of steps in the API. Ours are the two safe ones. Agents write their texts in repos |
| **Sheets**                                          | 4 of 26  | Read, add rows, write cells. Also: formulas, new sheets, colors, clear cells                                                            | **Have it.** Formulas are refused on purpose: one can send data to somebody else                                                 |

**Google has two ways in,** and the numbers above are both together: its ordinary APIs, with 201 calls for these five services, of which we use 25, and its own servers for agents, with 68 tools, of which we use 29. Most things exist in both.

### Google's other services, not connected

| Service                 | Calls | What it could do                                | Pick                                                                                       |
| ----------------------- | ----- | ----------------------------------------------- | ------------------------------------------------------------------------------------------ |
| **Contacts**            | 24    | Find the address of a person                    | **Only if he uses it.** Helps an assistant that writes to somebody new. Needs a new right  |
| **Tasks**               | 14    | See and check off his to-dos                    | **Only if he uses it.** Agents reach him through Agent Tools. Needs a new right            |
| **Slides**              | 5     | Read and make slides                            | **Only if he uses it.** The right for Drive covers it                                      |
| **Forms**               | 10    | Make a form, read the answers                   | **Only if he uses it.** Answers come from other people                                     |
| **Search Console**      | 11    | Is a site found on Google, and with which words | **Only if he uses it.** Useful for a public site. Agent Tools isn't one. Needs a new right |
| **Analytics: numbers**  | 11    | Visits of a site                                | **Only if he uses it.** Needs a new right                                                  |
| **Analytics: settings** | 55    | Change what gets counted                        | **Better not.** Nothing a runner needs                                                     |
| **YouTube**             | 83    | Videos, playlists, comments                     | **Better not.** Nothing to do with building, and it's public                               |
| **Photos**              | 19    | Albums and pictures                             | **Better not.** Very private                                                               |
| **Meet**                | 24    | Who was in a call, notes and recordings         | **Only if he uses it.** Shows what others said                                             |
| **Chat**                | 64    | Read and write in Google Chat                   | **Only if he uses it.** Discord is connected already                                       |
| **Keep**                | 7     | Notes                                           | **Only if he uses it.** As far as we know, Google only opens it for companies              |
| **Apps Script**         | 16    | Programs inside of documents                    | **Better not.** Runs code with his rights                                                  |

Google lists 317 APIs in all. The rest is for companies, phones, ads, and for running programs in Google's cloud. That cloud is _Never_: the project there holds the sign-ins of his sites and of this connector.

## What I'd add

| Tool                                 | Column | Careful words       | Needs   |
| ------------------------------------ | ------ | ------------------- | ------- |
| Get a file out of a mail, up to 3 MB | Reads  | none                | nothing |
| Delete a draft in Gmail              | Writes | Can't be undone     | nothing |
| Take a file out of Drive's trash     | Writes | none                | nothing |
| Stop sharing a file with somebody    | Writes | Changes who sees it | nothing |

**Rights:** none of the four needs a new one. With the five rights that we ask for today, Google allows 173 of the 201 calls.

**When:** he decided that Google's tools stay the way they are until Google makes that a problem, and that nobody prepares for that before February 1, 2027. New tools go through Google's own servers. Those have nothing for an attachment, for deleting a draft or for ending a share, so these three would need the ordinary APIs. After February 1, Google wants agents to stay away from those. So build them after that day, once somebody has tried whether the ordinary APIs still answer.

## The five that would help runners most

|     | Tool                                  | Without it                                                                                           |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | **Get a file out of a mail**          | Somebody sends a PDF, and he has to save it and pass it on                                           |
| 2   | **Stop sharing a file with somebody** | A tool shares a file, and he has to end that in Drive himself                                        |
| 3   | **Delete a draft in Gmail**           | Drafts of agents pile up, and he deletes them one by one                                             |
| 4   | **Take a file out of Drive's trash**  | If an agent puts away the wrong file, he has to bring it back within 30 days                         |
| 5   | **Find the address of a person**      | He looks up the address and tells the agent. It's _Only if he uses it_, because it needs a new right |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script ran 51 of the 55 tools in our own tests, against the pretend Google, and wrote down every call. Those tests don't run the other four, so what these call is read from the code.
- **Google's side:** its discovery documents, one count for each method. Their dates: Gmail 2026-12-14, Calendar 2026-12-16, Drive 2026-12-15, Docs 2026-12-17, Sheets 2026-12-16.
- **Google's servers for agents** have no such document that's open to everybody. Their tools are from Google's [reference pages](https://developers.google.com/workspace/guides/configure-mcp-servers), read on December 25, 2026, so that list may have gaps.
