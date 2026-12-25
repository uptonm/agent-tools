# Vercel

23 tools today. They use 26 of the 554 calls in the API. Worth adding: **6 tools,** 4 that look and 2 that change something. **The big gap: no agent can read the logs of a live site.**

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 8:** List projects, Get project, List deployments, Get deployment, List deployment events, List domains, Get domain, List env vars.

**Writes, 15,** with the careful words in brackets: Deploy again (May go live), Promote deployment (Goes live), Roll back production (Goes live), Cancel deployment (Stops what's running), Delete deployment (Can't be undone), Create project (May go live), Update project (Can break a site), Pause project (Takes a site offline), Unpause project (Goes live), Delete project (Can't be undone), Set env var (Can break a site), Delete env var (Can break a site), Add domain (Changes a live address), Verify domain (Changes a live address), Remove domain (Takes an address offline).

**List deployment events** sounds like it reads logs, but it only has the log of a build. [What workers need](../what-workers-need.md) says that Vercel's logs are there through our connector. That's only true for builds.

## What the API has beyond that

**How to read it:** "6 of 10" means that our tools use 6 of the 10 calls in that area.

| Area                                    | We use  | What it could do                                                                                                             | Pick                                                                                                                                               |
| --------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Logs of the live site**               | 0 of 1  | New: read what the site writes while it runs, and why a page failed                                                          | **Add.** The most useful one here. Our tool for "events" only reads the log of a build                                                             |
| **Errors, speed and traces**            | 0 of 13 | New: how many requests fail, how slow a page is. Also: follow one request, change what gets measured                         | **Add.** Only the reading. Some of it needs a paid plan                                                                                            |
| **Deployments**                         | 6 of 10 | List, build again, stop, delete, see why one failed. New: build a preview of a branch or commit. Also: read the files in one | **Add.** Today a tool can only repeat a deployment that's there. Only a preview: what goes live is another tool                                    |
| **Take live and roll back**             | 4 of 7  | Take a deployment live, go back, pause a project                                                                             | **Have it.** Covers the usual                                                                                                                      |
| **Checks before going live**            | 0 of 15 | New: see what a deployment waits for. Also: make a check, report one as passed                                               | **Add.** Only the reading. Reporting a check as passed would open a door that should wait                                                          |
| **Going live in steps**                 | 0 of 10 | Send a part of the visitors to the new version first                                                                         | **Only if he uses it.** For sites with many visitors                                                                                               |
| **Secrets in plain text**               | 0 of 2  | Read the value of an environment variable                                                                                    | **Never.** It hands out keys                                                                                                                       |
| **Keys**                                | 0 of 25 | Make, read and delete keys and tokens                                                                                        | **Never.** It hands out keys                                                                                                                       |
| **Environment variables**               | 4 of 5  | List names, set and delete our own ones                                                                                      | **Have it.** Changing the ones that others made needs a right that shows every value in every project                                              |
| **Shared variables, more environments** | 0 of 10 | Variables for several projects at once, an environment next to preview and production                                        | **Better not.** One change reaches all projects at once                                                                                            |
| **Ways past the lock on previews**      | 0 of 5  | Make a key that opens a locked preview                                                                                       | **Never.** It hands out a key. The integration doesn't ask for this right on purpose                                                               |
| **Domains of a project**                | 5 of 7  | List, add, check, take away. New: change where one leads to. Also: move one to another project                               | **Add.** Only where it leads. Today that means taking it away and adding it again                                                                  |
| **Hand a project to another team**      | 0 of 2  | Give a project away, or take one                                                                                             | **Never.** It can't be taken back                                                                                                                  |
| **Projects**                            | 5 of 8  | List, make, change and delete projects. Also: a picture for one                                                              | **Have it.** Covers the usual                                                                                                                      |
| **Domains of the team, and DNS**        | 2 of 25 | Change DNS records, give a deployment an address, see certificates                                                           | **Only if he uses it.** His DNS is at Cloudflare. Vercel renews certificates by itself                                                             |
| **Buying domains**                      | 0 of 19 | Check a price, buy, renew, move a domain, get its transfer code                                                              | **Never.** Costs money at once, and the code lets somebody take the domain                                                                         |
| **Costs**                               | 0 of 1  | New: what Vercel cost, per day and product                                                                                   | **Add.** He wants it to stay free. Our setup guide asks for this right already, and nothing uses it                                                |
| **Buying credit**                       | 0 of 1  | Pay for credit                                                                                                               | **Never.** Charges his card at once                                                                                                                |
| **Visitors**                            | 0 of 6  | Count visits and events, turn counting on                                                                                    | **Only if he uses it.** Only has numbers for sites where he turned it on                                                                           |
| **Clearing the cache**                  | 0 of 4  | Throw away stored pages, so that visitors get new ones                                                                       | **Only if he uses it.** Only matters when a site keeps pages for long                                                                              |
| **Redirects and routes**                | 0 of 15 | Send visitors elsewhere without a new deployment                                                                             | **Only if he uses it.** In the code, a second reader sees them                                                                                     |
| **Protection from attacks**             | 0 of 35 | See what was blocked, change the rules, turn on the mode for attacks                                                         | **Better not.** A wrong rule locks out visitors, and him                                                                                           |
| **Sending logs and events elsewhere**   | 0 of 17 | Send all logs to another address                                                                                             | **Better not.** What a site logs would leave Vercel. Events for our own site are set up by the site, not by an agent                               |
| **Settings that sites read live**       | 0 of 42 | Change a value or a switch without a new deployment                                                                          | **Only if he uses it.** Part of the right is given. No site of his that we know of uses it                                                         |
| **Files and databases**                 | 0 of 24 | Make and delete stores for files, read and write files on a drive                                                            | **Only if he uses it.** Can cost money, and deleting one can't be undone. He decided against Vercel's storage for artifacts: they go into the repo |
| **Computers in the cloud**              | 0 of 36 | Start a small computer, run commands on it                                                                                   | **Better not.** Can cost money. Runners have Boris                                                                                                 |
| **Builds and tests by Vercel**          | 0 of 59 | Run tests at Vercel, keep container images                                                                                   | **Only if he uses it.** His tests run on GitHub, and later on Boris                                                                                |
| **AI through Vercel**                   | 0 of 24 | Keys, limits and use of AI models                                                                                            | **Better not.** Hands out keys and costs money                                                                                                     |
| **Other services through Vercel**       | 0 of 51 | Add and remove services, get their keys                                                                                      | **Never.** Mostly for those who sell there. It gives out keys and can start a paid plan                                                            |
| **People and teams**                    | 0 of 46 | Invite and remove people, change what they may do, delete the team                                                           | **Never.** Lets somebody in, or locks him out                                                                                                      |
| **For large companies**                 | 0 of 29 | Private networks, several apps under one address                                                                             | **Only if he uses it.** Made for big teams                                                                                                         |

## What I'd add

| Tool                                    | Column | Careful words          | Needs              |
| --------------------------------------- | ------ | ---------------------- | ------------------ |
| Read the logs of the live site          | Reads  | none                   | one try, see below |
| Show errors and speed over time         | Reads  | none                   | one try, see below |
| See what a deployment is waiting for    | Reads  | none                   | nothing            |
| Show what Vercel costs                  | Reads  | none                   | nothing            |
| Build a preview of a branch or a commit | Writes | none                   | nothing            |
| Change where a domain leads             | Writes | Changes a live address | nothing            |

**When:** Tools that only look can come now. What changes something comes once workers have sign-ins of their own, [step 5](../../roadmap.md#by-hand-in-this-order). That's in [the decisions](../../decisions.md#december-25-2026), as Claude's pick.

**Rights:** the last four fit the rights in [our setup guide](../../setup.md#register-vercel): Deployments, Deployment Checks and Projects, and Billing to read. Nothing uses the ones for checks and billing yet.

**One try first:** Vercel's list of [rights for integrations](https://vercel.com/docs/integrations/install-an-integration/manage-integrations-reference) names none for logs of a live site, or for errors and speed. So it's open whether our integration gets them. If not, an access token of his would, and that one can do everything that he can.

**What to know about the logs:** Vercel [keeps them](https://vercel.com/docs/runtime-logs) for one hour on the free plan and one day on Pro. The call in the description only shows what happens from now on. For earlier ones, it points to another call that isn't in the description itself. A site can write private things into its logs, so `readsShow` has to say that. What sees private things comes after step 5 too. Whether logs count as that is for him to say.

**Where a domain leads** always waits for him, like all DNS. So that tool belongs on **Ask**.

## The five that would help runners most

|     | Tool                                        | Without it                                                                                                                                                               |
| --- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | **Read the logs of the live site**          | The page fails, and only Vercel's own page says why. He has to open it and copy the error for the runner                                                                 |
| 2   | **Build a preview of a branch or a commit** | Where a push doesn't build by itself, he builds it, or somebody with his Vercel sign-in. Our tools never touch the project that Agent Tools runs in, so not for that one |
| 3   | **Show errors and speed over time**         | After an update, only he can see on Vercel whether more goes wrong than before                                                                                           |
| 4   | **See what a deployment is waiting for**    | It looks stuck, and he has to look up why                                                                                                                                |
| 5   | **Show what Vercel costs**                  | He looks at the bill himself, or finds out when it comes                                                                                                                 |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script ran each of the 23 tools in our own tests, against the pretend Vercel, and wrote down every call. It then looked each one up in the description.
- **Vercel's side:** its OpenAPI description from `openapi.vercel.sh`, one count for each path and method. It has no real version number, only 0.0.1. Old versions of a call that still work count too.
- One more call, for signing in, isn't in that description.
