# Task texts for the tools that runners need most

These are the tools from [the research](README.md) that are made by hand. Each task is one area of one connector, and one pull request. Nothing here is decided until Claude has read it.

**51 tools:** 38 are in the 15 tasks below. 8 need one real try first, and 5 need something new from Mike or have to wait. A script counted that each of the 51 is in here once.

## In this order

| #                                                           | Task                                   | Tools | Column   | Blocked by           |
| ----------------------------------------------------------- | -------------------------------------- | ----- | -------- | -------------------- |
| [1](#1-github-see-what-a-build-says-and-what-it-saved)      | GitHub: what a build says and saved    | 3     | Reads    | nothing              |
| [2](#2-github-compare-and-see-what-a-branch-asks-for)       | GitHub: compare, history, rules        | 3     | Reads    | 1                    |
| [3](#3-github-search-issues-and-look-up-known-problems)     | GitHub: search and known problems      | 2     | Reads    | 2                    |
| [4](#4-vercel-what-a-deployment-waits-for-and-the-costs)    | Vercel: what it waits for, and costs   | 2     | Reads    | nothing              |
| [5](#5-linear-files-links-and-search-by-meaning)            | Linear: files, links, search           | 4     | Reads    | nothing              |
| [6](#6-cloudflare-who-changed-what-and-free-domains)        | Cloudflare: changes and free domains   | 2     | Reads    | nothing              |
| [7](#7-github-comment-on-a-line-and-take-back-a-merge)      | GitHub: pull requests                  | 2     | Writes   | 3, and "When" below  |
| [8](#8-github-one-job-a-release-a-label)                    | GitHub: one job, a release, a label    | 3     | Writes   | 7                    |
| [9](#9-vercel-build-a-preview-and-change-a-domain)          | Vercel: a preview, and a domain        | 2     | Writes   | 4, and "When" below  |
| [10](#10-linear-several-issues-files-and-comments)          | Linear: issues, files, comments        | 4     | Writes   | 5, and "When" below  |
| [11](#11-beszel-services-their-logs-and-updates)            | Beszel: services, logs, updates        | 3     | Reads    | nothing              |
| [12](#12-home-assistant-read-automations-and-find-mistakes) | Home Assistant: read and find mistakes | 4     | Reads    | nothing              |
| [13](#13-home-assistant-write-an-automation)                | Home Assistant: write an automation    | 1     | Writes   | 12, and "When" below |
| [14](#14-unifi-change-a-name-and-see-the-connections)       | UniFi: a name, and the connections     | 2     | one each | "When" below         |
| [15](#15-uptime-kuma-three-more-kinds-of-monitor)           | Uptime Kuma: three kinds of monitor    | 1     | Writes   | "When" below         |

**Vercel's logs of a live site** should come first of all, but they need a try. Their text is [at the end](#text-that-waits-vercels-logs), ready to become a task.

## Lines for Claude: what needs one real try

None of these is a task. Each takes one call or two.

**None of them can be tried from T3 Code's machine.** We looked on December 25, 2026, after pull request 85. The keys of our own apps at Vercel, Discord and GitHub are secret settings of the live site, and Vercel gives them to nobody else. UniFi's last backup needs a call that the machine at home doesn't know yet. So the first call of each new tool is the try:

- Vercel's logs and Discord's search come with the API tools of those connectors. They're Off, somebody turns on the one, and one call answers it.
- The four for GitHub get built Off, and are tried in one pull request in `uptonm/agent-tools-test`. Mike said yes to that one.
- A service's no takes the tool out again.

1. **Vercel's logs of a live site, and errors and speed over time.** Vercel names no right for either. Somebody whose integration had every right [still got a no for the logs](https://community.vercel.com/t/403-forbidden-on-runtime-logs-endpoint-via-vercel-integration-despite-having-all-scopes/31201) in January 2026, and nobody solved it there. So I expect a no. Then only an access token of Mike's opens them, and that one can do all that he can.
   - Try: `GET /v1/projects/{projectId}/deployments/{deploymentId}/runtime-logs` and `GET /v1/observability/metrics/schema`, with our integration's sign-in.
2. **GitHub, in `uptonm/agent-tools-test`, with our App:**
   - Bring the newest `main` into a pull request: `PUT /repos/{o}/{r}/pulls/{n}/update-branch`. GitHub's two lists disagree about Apps.
   - Answer a comment on a line: `POST /repos/{o}/{r}/pulls/{n}/comments/{id}/replies`. The same. If that's a no, try `POST /repos/{o}/{r}/pulls/{n}/comments` with `in_reply_to`, which is open to Apps.
   - Mark a comment as resolved, or open it again: `resolveReviewThread` and `unresolveReviewThread` in GraphQL. GitHub names no right.
   - Mark a draft as ready, or back: `markPullRequestReadyForReview` and `convertPullRequestToDraft` in GraphQL. GitHub names no right here either. My GitHub page missed that.
3. **Discord: search all messages.** `GET /guilds/{guild_id}/messages/search`. Its docs ask for the right to read old messages, and for the switch "Message Content Intent". One call shows whether ours has both.
4. **UniFi: when the last backup was made.** Only the unofficial part has it.

The four for GitHub become one task, "GitHub: finish a pull request", all Writes, after task 7. Careful words: "Tells other people" for ready, "Sends to other people" for an answer, none for the other two.

## What waits for Mike, for each service

- **Cloudflare:** testing how Cloudflare treats a request needs the right "Allow Request Tracer Read", and a new sign-in.
- **Vercel:** an access token, if the try above is a no. And one question: is he on Pro? Costs are only there on Pro and Enterprise. Our docs don't say.
- **Google, all 4:** a file out of a mail, delete a draft, take a file out of Drive's trash, stop sharing. He decided that newer tools go through Google's own servers, and that nothing else gets built before February 1, 2027. I asked those servers for their list, without any account: 30 tools for Gmail and 18 for Drive, and none of these four. They need no new right.
- **Beszel:** at least version 0.21.0, for logs and updates. Which one he runs isn't written down.
- **Home Assistant:** the user that our key belongs to has to be an administrator.
- **UniFi and Uptime Kuma:** nothing.

## When

- **Tasks 1 to 6, 11 and 12 only look,** so they can come now. The one part to decide is the log of a service in 11, which can hold private things.
- **The rest changes something.** By your own pick, that waits for step 5, when workers have sign-ins of their own. At 4:08 PM Mike said to add new tools "defaulting them to never". If the new ones here start on Off too, no worker can use them before he turns them on, and nothing has to wait. That's for you to say.
- **Today a new tool follows its column,** also for agents that are in already. In Linear and Home Assistant, Writes are on Allow, so a new one would run without asking from its first day. So 10 and 13 come after the way to start on Off is there, or they go into `startOnAsk`.

## What blocks what

- **Tasks for the same connector go one after the other.** They change the same list of tools and the same pretend service.
- **Different connectors can go at the same time.** They only meet in `tests/connector-cases.ts`, or in `tests/home-lab-cases.ts` for those at home: a few lines each, easy to put together.
- **11 to 15 each need a new CLI release, and the machine at home has to take it.** So it's best to merge them close together, with one release.
- **The other thread makes tools from descriptions.** For the calls named here, the one made by hand counts. Its script has to leave these out.

## What holds for every task

The worker gets this part with each text.

- Read "Add a connector" and "Rules for tools" in [AGENTS.md](../../../AGENTS.md). They count more than this page.
- Only `client.ts` talks to the service, and Zod checks every answer. One file for each thing in `operations/`, and one for each tool in `tools/`.
- A tool under Reads has the effect `read`. Under Writes it's `write` when it only adds, and `destructive` when it replaces or removes something. Each of those has `careful`, an `action`, and a `preview` when what it does depends on what's there.
- Inputs are flat: text, numbers, yes or no. Names match exactly, and several matches are a no.
- Secrets never come back. The tool says that it left something out.
- The pretend service gets each new call, also its refusals, copied from what the real one sends. Then one good call for each tool: in `tests/connector-cases.ts`, or for GitHub's changes, Cloudflare, UniFi and the ones at home in their own list of cases.
- No call to a real account, and no key.
- The pull request changes `docs/setup.md` and the spec with the code, and names each new tool that has careful words.
- **Done when:** `bun run check` passes, each tool has a test for a good call and for each refusal in the text, and the pull request is open, made with `bun run pull-request`.

Below, "Done when" only says what comes on top of that.

## 1. GitHub: see what a build says, and what it saved

**Why:** when a check fails, a worker today reads the whole log. The exact line and the saved report are one call away.

**Tools, all Reads:**

- `github_list_check_annotations`: what a check complains about, line by line. Input: repo, pull request or commit, and the check's name if there are several.
  - `GET /repos/{o}/{r}/commits/{ref}/check-runs`, then `GET /repos/{o}/{r}/check-runs/{id}/annotations`, 100 per page.
  - Returns file, first and last line, level, title and message.
- `github_list_run_files`: the files that a build saved. Input: repo and run.
  - `GET /repos/{o}/{r}/actions/runs/{run_id}/artifacts`. Returns name, ID, size, and whether it's gone and when.
- `github_get_run_file`: one of these, up to 3 MB. Input: repo and the file's ID.
  - `GET /repos/{o}/{r}/actions/artifacts/{id}`, then `…/{id}/zip`. GitHub answers with another address, good for one minute.
  - It's always a ZIP. Set `returnsFile`, and look at the size before you load it.

**Careful:** the client follows such an address only to GitHub's own two hosts, as it does for a log. Keep that. A saved file can hold private things, so say in its description that it's whatever the build wrote.

**The pretend service learns:** a check with two complaints, a run with three files, one of them gone and one over 3 MB, and the other address. A file that's gone answers 410.

**Done when:** a file that's too big or gone says so in plain words, and an address on another host is refused.

## 2. GitHub: compare, and see what a branch asks for

**Tools, all Reads:**

- `github_compare`: two branches, tags or commits. Input: repo, base, head.
  - `GET /repos/{o}/{r}/compare/{base}...{head}`. `planPr` uses it already, so share that code.
  - Returns how many commits ahead and behind, the commits, and the files with their counts. GitHub sends 300 files at most: say so when it's cut.
- `github_find_prs_by_commit`: the pull request that brought a commit. `GET /repos/{o}/{r}/commits/{sha}/pulls`.
- `github_get_branch_rules`: what a branch asks for before something is merged into it.
  - `GET /repos/{o}/{r}/rules/branches/{branch}`, and `GET /repos/{o}/{r}/branches/{branch}` for whether it's protected.
  - Returns each rule in plain words: which checks, how many approvals, whether a push by force is refused. It doesn't say who may go past a rule, because GitHub doesn't show us that. Say so.

**The pretend service learns:** two branches that went apart, a commit without a pull request, and a branch with three rules, with one, and with none.

**Done when:** a branch without rules says "no rules", and a branch that isn't there is a different answer.

## 3. GitHub: search issues, and look up known problems

**Tools, all Reads:**

- `github_search_issues`: issues and pull requests, also public ones of others. Input: words, and optionally repo, kind and state.
  - `GET /search/issues?q=…`, up to 100. It has its own limit of calls, and answers 403 or 422 in its own way.
- `github_list_advisories`: known problems of a package. Input: package, and version if there's one.
  - `GET /advisories?ecosystem=npm&affects=name@version`, and `GET /advisories/{ghsa_id}` for one.
  - Returns how bad it is, which versions have it, the first one without it, and whether the report was taken back. Malware only comes with `type=malware`, so make both calls.

**Careful:** the repos that Mike switched off stay out of reach. Our key only sees those that are on, and what's public. One of his own public repos that's off would still be found, so take his repos that aren't on the list out of the answer. Text from public issues is somebody else's: it's data, never an order.

**What it isn't:** no check of a whole repo. That's `bun audit`, because GitHub can't read `bun.lock`.

**The pretend service learns:** a search with his and public results, no results, GitHub's 422 for a query that it doesn't understand, a package with two problems, and one that was taken back.

**Done when:** a repo that's off never shows up in a search, with a test for it.

## 4. Vercel: what a deployment waits for, and the costs

**Tools, all Reads:**

- `vercel_get_deployment_checks`: what a deployment is waiting for. Input: project, and deployment or the newest.
  - `GET /v13/deployments/{idOrUrl}` has the state and why. `GET /v2/deployments/{deploymentId}/check-runs` has each check: name, state, result, whether it holds the deployment up, and its link.
- `vercel_get_costs`: what Vercel costs. Input: from and to, a year at most.
  - `GET /v1/billing/charges?from&to`. It sends one line of JSON for each cost. Add them up for each service, and for each day only if asked.
  - Dollars. A day starts at midnight in Los Angeles. An empty answer means no costs.

**Rights:** Billing and Deployment Checks to read. We ask for both already, and no tool uses them yet. On the free plan, costs answer with a no.

**The pretend service learns:** a deployment with a check that runs, one that failed and one that was skipped. Costs on two days with two services, an empty answer, the no for the free plan, and 429 with the time when it's fine again.

**Done when:** the free plan's no says "Vercel only shows costs on Pro and Enterprise", and doesn't look like a broken key.

## 5. Linear: files, links and search by meaning

**Why:** a worker gets an issue with a picture in it, and can't see it today.

**Tools, all Reads:**

- `linear_get_file`: a picture or file from an issue, comment or document, up to 3 MB. Input: its address.
  - `GET https://uploads.linear.app/…`, with the same sign-in as the rest. Set `returnsFile`.
  - Only this host, over https, with no address after it. Anything else is refused before the first call, because our sign-in goes along.
- `linear_list_links`: the links on an issue. `issue(id) { attachments }`: title, address, kind, date.
- `linear_find_issue`: the issue for a pull request or a branch. `attachmentsForURL(url)` for an address, `issueVcsBranchSearch(branchName)` for a branch.
- `linear_search_by_meaning`: issues, projects, documents and initiatives. `semanticSearch(query, types, maxResults)`, 50 at most.

**The pretend service learns:** the upload host with a picture, a file over 3 MB, one of another workspace, and one that moves on to another host. An issue with two links, a branch without an issue, and a search with one result of each kind.

**Done when:** a test shows that the sign-in never goes to another host.

## 6. Cloudflare: who changed what, and free domains

**Tools, all Reads:**

- `cloudflare_list_account_changes`: who changed what. Input: from and to, and optionally a domain or a person.
  - `GET /accounts/{account_id}/logs/audit`. `since` and `before` have to be there. Pages go by `cursor`.
  - Returns the time, who, by site or by key, what, on which thing, and whether it worked.
  - **Leave out `resource.request`, `resource.response` and `raw`.** They can hold a secret. The tool says that it left them out.
- `cloudflare_check_domain`: whether a domain is free, and its price. Input: up to 20 names.
  - `POST /accounts/{account_id}/registrar/domain-check`. It's a POST that only looks. The client has none for that yet, so add one that may only be used for reads. Don't use the one for changes.
  - Returns free or not, why not, the price of the first year and of each year after.
  - Nothing here buys a domain, and `docs/setup.md` says so.

**Rights:** `audit-logs.read` and `registrar-domains.read`. We ask for both. A sign-in from before may not have them: `needing` says so.

**The pretend service learns:** two pages of changes, one with a secret in its request, and the refusal without the right. Four domains: free, taken, dear, and an ending that Cloudflare doesn't sell.

**Done when:** a test puts a secret in a change and shows that it never comes back.

## 7. GitHub: comment on a line, and take back a merge

**Tools, all Writes:**

- `github_comment_on_line`: "Sends to other people". Effect `write`. Input: repo, pull request, file, line, the text, and optionally the first line and the old side.
  - `POST /repos/{o}/{r}/pulls/{n}/comments` with `commit_id`, `path`, `line`, `side`. Take the commit from the pull request as it's now.
  - The text goes into `privateInputs`. The preview shows the line.
- `github_revert_pr`: opens a pull request that takes back a merged one. No careful words: it changes nothing until somebody merges it. Effect `write`.
  - `revertPullRequest` in GraphQL. `revertPull` in `operations/changes/unattended.ts` makes that call already, and it worked with our App in the test repo. Take the call out into its own file, and leave the merge behind: this tool never merges.
  - Refuse one that isn't merged. When GitHub can't do it, mostly because of a conflict, say so.

**Rights:** Pull requests, and Contents for the second.

**The pretend service learns:** a comment on a line that isn't in the change, which answers 422, and a revert with a conflict. The queue's own revert keeps its tests.

**Done when:** a test shows that a revert stays open, and the queue still works as before.

## 8. GitHub: one job, a release, a label

**Tools, all Writes:**

- `github_rerun_job`: "May go live". Effect `destructive`, like `github_rerun_workflow`. Input: repo and the job's ID.
  - `POST /repos/{o}/{r}/actions/jobs/{job_id}/rerun`. Right: Actions. The jobs after it run again too, so the preview names them.
- `github_update_release`: change a release, or publish a draft. "Goes out to others". Effect `destructive`, and it belongs into `startOnAsk`, next to `github_create_release`.
  - `PATCH /repos/{o}/{r}/releases/{id}` with only what changes. Right: Contents. The preview shows before and after, and says it when a draft goes public.
- `github_create_label`: no careful words. Effect `write`. Input: repo, name, color, description.
  - `POST /repos/{o}/{r}/labels`. Right: Issues. One with that name answers 422.

**The pretend service learns:** the three calls, a job that still runs, a draft, and a label that's there already.

**Done when:** a test shows that changing only the text of a draft doesn't publish it.

## 9. Vercel: build a preview, and change a domain

**Tools, all Writes:**

- `vercel_create_preview`: builds a branch or a commit. No careful words. Effect `write`. Input: project, branch, and commit if there's one.
  - `POST /v13/deployments?forceNew=1` with `name`, `project` and `gitSource`: `type`, `repoId`, `ref`, `sha`. `repoId` comes from the project's `link`, which has to go into its schema.
  - Never send `target`. Without it, Vercel makes a preview. Refuse the project's production branch.
- `vercel_update_domain`: where a domain leads, to a branch or on to another domain. "Changes a live address". Effect `destructive`. DNS always waits for Mike, so it belongs on Ask.
  - `PATCH /v9/projects/{idOrName}/domains/{domain}` with `gitBranch`, `redirect` and `redirectStatusCode`.
  - The preview shows where it leads now and then. `guardOwnHosts` refuses our own addresses, and `openProject` our own project.

**The pretend service learns:** both calls. It refuses a build with a `target`, a project without a repo, a branch that isn't there, and answers 409 while a project is being moved.

**Done when:** tests show that nothing here can go live by building, and that our own addresses are refused.

## 10. Linear: several issues, files and comments

**Tools, all Writes, none with careful words.** Writes are on Allow in Linear: see "When".

- `linear_create_issues`: up to 50 at once. Effect `write`.
  - `issueBatchCreate`. All of them or none. Inputs are flat, so the list is one text: one issue per line, and the worker writes down its form in the tool's description. The preview shows every title.
- `linear_attach_file`: puts a picture or file on an issue. Effect `write`. Input: the issue, `fileInput()`, a title.
  - `fileUpload` gives an address, good for one minute. `PUT` the file there with exactly the headers that came along, without our sign-in. Then `attachmentCreate` with the file's address.
  - Never send `makePublic`.
- `linear_resolve_comment`: marks a comment thread as done, or opens it again. Effect `destructive`. `commentResolve` and `commentUnresolve`. Only the first comment of a thread can do that: say so for an answer in it.
- `linear_restore_document`: brings back a deleted document. Effect `destructive`, as `linear_restore_issue` has it today. `documentUnarchive`.

`docs/setup.md` says today that uploading files is left out on purpose. Change that sentence with this task.

**The pretend service learns:** a batch with one bad issue, where nothing is made. The upload address, which refuses a wrong size and a header that's missing. A comment that's an answer. A document that isn't deleted.

**Done when:** a test shows that our sign-in doesn't go to the upload address, and that a bad batch makes nothing.

## 11. Beszel: services, their logs and updates

**Tools, all Reads:**

- `beszel_list_services`: the services of a machine, those that failed first. Input: machine, and "only failed".
  - The table `systemd_services`. State: 0 runs, 1 stopped, 2 failed, 3 starting, 4 stopping, 5 loads again.
  - For one service, `GET /api/beszel/systemd/info?system&service` has more. Take only the result, the restarts and the times. The rest can hold a key from the service's settings.
- `beszel_get_service_logs`: the log of one service. `GET /api/beszel/systemd/logs?system&service`. `getContainerLogs` shows how.
- `beszel_list_updates`: what waits on a machine, those for security first. `GET /api/beszel/package-updates?system`.

**Versions:** services since 0.16, logs and updates since 0.21.0. An older hub answers 404: say which version it takes.

**Private:** a log can hold a key. `readsShow` says "the logs of your machines". The log of a container is there today, so this is nothing new in kind.

**The pretend service learns:** three services, one failed. An empty log, which means that Beszel's program on the machine may not read it: say that, and not "no log". A hub from before each version.

**Done when:** a test puts a key among a service's details and shows that it never comes back.

## 12. Home Assistant: read automations, and find mistakes

**Tools, all Reads:**

- `assistant_get_automation`: how an automation, a script or a scene is written.
  - `GET /api/config/{automation|script|scene}/config/{id}`. Only those made on its pages. For one from a file it answers 404: say that it's written in a file.
  - **Don't use `automation/config` over the socket.** Its answer has the real values of `!secret`. This one doesn't. Hide `webhook_id` too: whoever knows it can start the automation.
- `assistant_get_last_run`: why an automation or a script ran, or why it didn't.
  - `trace/list` and `trace/get` over the socket. Return the steps, the times, the result and the error. Leave out the settings and the variables, and say so.
- `assistant_check_config`: checks the settings for mistakes and changes nothing.
  - `POST /api/config/core/check_config`. Its text can quote a value: show the file and the line, and cut the rest, as `template-socket.ts` does.
- `assistant_list_repairs`: what it wants repaired. `repairs/list_issues` over the socket. It sends no ready text, only names: return those with the link.

**Right:** the user has to be an administrator. Without that, it answers 401: say which switch it is.

`template-socket.ts` is the only socket today, and only for templates. Take what they share into one file.

**The pretend service learns:** one of each kind, one from a file, an automation with a webhook, a run that stopped at a condition, settings with a mistake that quotes a password, and two repairs.

**Done when:** tests show that neither the webhook, a password nor a variable comes back.

## 13. Home Assistant: write an automation

**Tool, Writes:** `assistant_write_automation`. "Can open a lock". Effect `destructive`. It belongs into `startOnAsk`, next to `assistant_trigger_automation`.

- `POST /api/config/{automation|script|scene}/config/{id}` with JSON, as one text. It replaces the whole thing and runs from then on. A new one gets a new ID.
- The preview shows before and after, all of it. Mike decides by that.
- When what's there has a webhook, the text has a mark in its place. Put the real one back before saving, and never save the mark.
- Refuse to change one that somebody else changed since it was read.
- A mistake answers 400 with "Message malformed: …".

**The pretend service learns:** to save, to refuse with a 400, and to start it again by itself.

**Done when:** tests show the preview for a new one and a changed one, that a webhook stays as it was, and that a new agent has to ask.

## 14. UniFi: change a name, and see the connections

- `unifi_update_dns_name`, Writes: where a name at home leads. "Changes a live address". Effect `destructive`. On Ask.
  - `PUT /v1/sites/{siteId}/dns/policies/{id}` with the whole entry. The client can't `put` yet.
  - `guardOwnNames` refuses the names that Home Connection uses. The preview shows before and after.
- `unifi_list_vpns`, Reads: the internet connections by name, and the VPNs.
  - `GET /v1/sites/{siteId}/wans`, `/vpn/servers` and `/vpn/site-to-site-tunnels`.
  - The internet connections come **without** a state. Whether the internet works is in `unifi_get_site_health` today. Say that in the description.

**The pretend service learns:** the four calls, and the 404 of an older console.

**Done when:** a test shows that a name which the machine at home needs is refused.

## 15. Uptime Kuma: three more kinds of monitor

**Tool, Writes:** `uptime-kuma_create_special_monitor`. "Calls any address", like `create_monitor`. Effect `write`.

- `add` over the socket, with `type`:
  - `docker`: a container. It needs the ID of a machine with Docker that Mike added in Kuma. Kuma sends them as `dockerHostList` after the sign-in.
  - `dns`: a name, with which server to ask and which kind of entry.
  - `json-query`: a value on a page, with where it is, how to compare and what it has to be.
- `planNewMonitor` has what all kinds share.

It never adds a machine with Docker: that opens all of its containers. `docs/setup.md` says so.

**The pretend service learns:** the list of Docker machines, also an empty one, and the three kinds.

**Done when:** without a Docker machine, the tool says where Mike adds one.

## Text that waits: Vercel's logs

It becomes a task once the try has worked, or Mike has given a token.

**Vercel: read the logs of the live site.** One tool, Reads: `vercel_get_runtime_logs`. After task 4.

- Input: project, and optionally the deployment, a level, and words to look for. Without a deployment, it's the one that's live.
- `GET /v1/projects/{projectId}/deployments/{deploymentId}/runtime-logs` sends a line of JSON for each log, and stays open for five minutes. It only looks 10 seconds back. So close it after 20 seconds, or after 200 lines.
- For earlier ones, Vercel's description points to `POST /v1/observability/events` with `event: "vercel.log"` and a time. That call isn't in the description itself. The try has to show whether it answers: a tool that only sees the next 20 seconds helps much less.
- Returns the time, level, method, path, answer and message, and whether Vercel cut it.
- **Private:** a site can write anything into its log. `readsShow` says "what your sites write into their logs".
- **The pretend service learns:** a slow stream, a line that comes in two parts, one that was cut, no lines at all, and the 403.
- **Done when:** no call lasts longer than 25 seconds, and the 403 says what's missing.
