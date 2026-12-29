# Agent identities and permissions

Every connector can read and change things. Agent Tools stands between your agents and your services, and decides who may do what. This spec says who is calling, what that caller may do, and how you set it.

## Finding your way

The sidebar stays the same width as you move between pages. On a phone, **Menu** opens the same grouped destinations, marks the current page and shows the Approvals count. Back closes the menu. Notifications and account actions are there too.

On iPhone, Safari and the installed app follow the system appearance and extend their surfaces to the screen edges. The installed app uses a dark header behind the white system status icons in both appearances. The header, navigation and other controls leave room for the notch, the Home indicator and the side insets when the phone is turned.

Page titles and actions share one header. Related views use a short underline for the active choice. A second pane, when needed, sits beside the main workspace. On lists with guided search, scroll to the top on a phone or use the search button to reveal the field. Saved filters belong to this browser and list. A link with explicit filters takes precedence.

Open pages check for changes while visible. An unchanged page stays quiet. If a refresh cannot catch up to a change, the page says it may be out of date and keeps checking. Use **Refresh**, or pull down from the top on a touchscreen, to check again yourself. As you pull, the page follows your finger and reveals the refresh indicator above it. Release when it says “Release to refresh.” A short pull or a cancelled gesture puts the page back. The indicator shows while a manual refresh runs and closes when it settles. If the request fails, use **Try again**. Background checks stay quiet. The page waits if you have a draft or an open dialog.

## Who is calling

The site can show a page's title and loading state while the server gets its data. The server checks who can see each page before it reads the owner's data. The browser can prepare the route ahead of a visit. The page reads the current decisions and permissions when it opens.

| Caller | How it's known | What it may do |
| --- | --- | --- |
| **An agent** | It signs in over MCP, and you allow it once | What its own permissions say |
| **The CLI, with your sign-in** | The token of a machine that you count as yourself | Owner tools without asking. Tools that require an agent sign-in stay unavailable. |
| **The CLI, with an agent's sign-in** | A token of its own, which you allow once. Without a name, it's Unnamed | What its own permissions say |

- **You are only you when you signed in yourself.** Clerk can sign others in as you: a person for support, or an agent. Such a sign-in opens nothing here. It can't see a page, press a button, approve anything, or connect a machine or a service.
- **The CLI is whoever its sign-in says.** With one that counts as you, whatever runs it is you, an agent included. An agent on a machine can have one of its own, and a machine can have none that counts as you: see [Who is using the CLI](cli-identities.md).
- **One agent is one app that signed in,** such as Muse, or Claude. It has one entry on the Agents page, one set of permissions and one history.
- **Chats, threads and subagents aren't agents of their own.** They share the permissions of the app they run in. If the app says which one made a call, Activity shows it.
- **A name proves nothing.** An agent picks its own, so its page always shows the address that got your approval next to it.

## What an agent may do

**Each tool has an effective setting for each agent.** Some tools stop at Ask. Even with permission, a call needs a working connection and the rights the service requires.

| Set to | What the agent gets |
| --- | --- |
| **Off** | It cannot call the tool. The ordinary tool list and search leave it out. |
| **Ask** | Each call waits for you in Approvals |
| **Allow** | It runs at once |

### Two columns for each connector

- **Reads** only look things up. Everything else is under **Writes**. Google still has separate settings for Gmail, Calendar and Drive.
- **At sign-in and in presets**, the two columns set defaults. An individual setting takes precedence until you reset it. A new handmade tool follows its column unless it explicitly starts Off. [API tools](all-api-tools.md#off-until-you-turn-one-on) have their own defaults.
- **After sign-in**, open the service under Agents or the agent under Connectors. Both show the same effective settings. On an agent’s page, opening one service closes the previous one, including during search. Choose Off, Ask or Allow on one tool to save immediately. **Reset** restores its inherited setting. Neither editor changes a whole column or group in one press.
- **Effective access** counts tools on Allow, Ask and Off. Smaller bars give the same breakdown for each service and category. An all-Off section opens like any other. Search reveals matching tools across the catalog, including tools that are off.

GitHub tool listings show the agent’s effective access and the credential state separately. GitHub App tools use the installation. The [personal-token tools](all-api-tools.md#github-repository-notifications) require a classic token with verified scopes and a matching account. The expiry date is optional. Repository calls require a switched-on repository. Retired Source Imports tools stay blocked. Saving the token leaves the agent’s settings as they were. The repository notifications read stays unchecked until it succeeds, and a refusal shows what GitHub or Agent Tools blocked. When the installation works, Connectors shows partial availability for a blocked notifications route and explains why. An unchecked route alone leaves the App connected.

### An agent's own profile and access

Under **Agent Tools → Agents**, each of these tools starts Off. Each acts only for the signed-in agent. An owner's machine sign-in cannot use them.

| Tool | What it does |
| --- | --- |
| `self_update_profile` | A named agent can set its display name, picture or both. Agents keeps the original sign-in name and origin visible. Its identity, credentials, history and permissions stay the same. |
| `self_list_tools` | An active agent can inspect its own effective settings for every permissioned tool, even one that's Off. Results distinguish missing connections, missing declared API rights, CLI-only tools and calls that need approval. It reads saved settings without testing services, exposing secrets or calling a listed tool. |
| `self_request_tool_access` | A named agent can ask you to raise one of its own tool settings. The request tool itself can only be Off or Ask. |

Where Agent Tools shows an agent, it looks up the agent's current display name and picture by its saved ID. This includes old calls, requests and answers. The original sign-in name still works in CLI commands that select a sign-in. A delivered notification and the exact text of what somebody approved are receipts of what was sent or seen at the time.

**An access request is for future calls.** The agent gives an exact tool name, the setting it needs and its reason. It can ask to go from Off to Ask or Allow, or from Ask to Allow where permitted. It cannot request the request tool itself or get around an Ask limit.

Only you can **Grant access** or **Deny** in [Approvals](#from-a-request). The grant applies to that agent and tool until you change or revoke it. Ask still waits for approval on each use. The decision never runs the tool or connects a service. Approval rechecks the requested change, including the API version where applicable. A stale request cannot overwrite your newer choice. See [setup](../setup.md#agents) for image limits, catalog paging and how an agent retrieves your answer.

### Which repos they reach

**You pick the GitHub repos that Agent Tools gets to,** with a switch for each on GitHub's page under Connectors. That counts for everybody alike: every agent, your machines, Specs and Tasks. The agent's effective tool settings still apply in every enabled repo.

- **A repo is off until you turn it on,** also one that's new on GitHub. With none on, nothing on GitHub can be read or changed. No list never means all of them.
- **Some were on from the start,** when these switches came: the repos where you had approved a spec, and those of the projects in your queue. Those were in use already. All others started off, and so did one that GitHub didn't show any more.
- **Each key that we ask GitHub for only opens the repos that are on,** and one for a change only the repo that it's about. So GitHub itself refuses the others. A public repo of yours is the exception, because GitHub shows it to everybody: Agent Tools refuses it by itself while it's off.
- **Public repos of other people can be read,** as on GitHub without a sign-in. They can't be changed.
- **What's off is refused with the name of that page.** It sounds the same for a repo that isn't there, so nobody finds out by asking what else you have.
- **It counts from the next call.** One that you approved earlier is looked at again when it runs.
- **Only you change it.** Press the switch on that page or approve [a request for one repo](#settings-an-agent-can-ask-you-to-change).
- **GitHub's own list is the outer wall.** A repo that you didn't give the App isn't on the page, and a link there leads to where you add it.
- **Specs of a repo that you turn off are gone from the list at once,** the approved ones too. Turn it on again, and they're back with what you had approved.
- **In Tasks, nothing starts and nothing is merged in a repo that's off.** The page says so. It's no failed try, and it goes on by itself once the repo is on. A worker that's on a task there goes on to its end and can still report. Its pull request waits.
- **A repo that GitHub doesn't show any more isn't on for Tasks,** even while its switch is still on. A new repo with the same name starts off. When the App sees the old one again, it's on as before. After 30 days the switch goes too. On Connectors it stays, so you can switch it off.
- **A worker isn't held by this list yet.** It runs on T3 Code's machine and uses your own GitHub sign-in there, which gets to all of your repos. That ends when workers get [a sign-in of their own](tasks.md#what-isnt-built).
- **Disconnecting GitHub, or connecting another account, empties the list.**

### Tools to be careful with

Some tools send something to other people, delete, put something live, unlock, change who gets in, or can't be undone. The settings include a short warning for each of these tools. In the compact editor the warning is available to a screen reader.

- **The words change nothing by themselves.** They're there for when you choose.
- **A preset can have such a tool on Ask,** in a column that's on Allow. It's custom like any other: you see it on the row, and can change it.
- **A tool never decides by what's in a call.** Where one part of it needs more care, it's two tools: writing a file to a branch, and writing one straight to the default branch.

### From a request

Approvals shows **Waiting for you**, **In progress**, **Decided** and **Updates** as applicable. On a phone, **Requests** opens the list. Filter by Access requests, Tool calls, Questions, Action requests, Notices or Other decisions. Opening a row keeps its filter. Updates need no answer.

A tool call shows what will run and the inputs it will use. An access request shows who is asking, the current and proposed settings, and the reason. A linked spec proposal opens its [review in Specs](specs-and-artifacts.md#until-its-built).

Where a tool call offers **Always allow**, that choice approves the current call and sets this one tool to Allow for the requesting agent. That's the quickest way to end a question that comes too often.

**Provision artifact storage** offers Off and Ask. Every run requires your approval, so this request has no **Always allow** button. See [provisioning storage credentials](specs-and-artifacts.md#provisioning-storage-credentials).

### What stays, whatever you set

- **What nobody is shown:** passwords, keys, and the values of variables.
- **A write tells the agent nothing that its Reads don't.** A request shows you what's there now and what would change. The agent only gets to see that if it may read it.
- **A service can ask you something itself,** as Google does for some changes. That waits in Approvals too, and says who asks.

## The Agents roster

Search the roster by name, address, status or sign-in type. A waiting sign-in gets access only when you choose its settings. Other sign-ins keep theirs.

Agent settings shows the original address or machine claim, sign-in and access dates, last use and who last changed permissions. **Sign-in settings and activity** holds the controls, presets, recent activity and **Tool discovery**. Automatic, Every tool and A search change how the agent finds tools. They leave its permissions alone.

## Pause an agent

- **Pause agent** on the Agents page stops that agent’s tool calls from its next call. This includes finding tools and getting approval results, over MCP or with that agent’s CLI sign-in. The refusal says that you paused it, nothing changed, and it should wait for you to resume it.
- **Resume agent** restores access with its saved settings. Changes already started can finish. A waiting approval can be denied while the agent is paused, or approved after it resumes if the request hasn’t expired.
- **Pause all sign-ins** stops ordinary tool calls from agent sign-ins, over MCP and the CLI. Queue workers keep running and can start new work. **Resume all sign-ins** clears that pause alone. Individual pauses, saved permissions, and the combined pause are kept.
- **Pause agents and queue** also holds the [task queue](tasks.md#runs). **Resume agents and queue** releases that combined pause. Agents shows which pauses are on and which agents are individually paused.
- **Only the owner pauses or resumes an agent, on the Agents page.** An individual pause leaves other agents, your own machine sign-ins, queue workers and scheduled runs going. A worker using that CLI sign-in can still [finish and report its run](tasks.md#runs). Machines manages sign-ins and isolation. Tasks manages queue runs.
- **A queue worker names its specific run.** During an individual pause or a pause of all sign-ins, use `--run` to read approved specs and retrieve that run’s approval results with the CLI. The queue supplies the run ID in its instructions. Permission changes apply on the next queue worker call, even during the sign-in pause.

## Presets

A preset is a starting point, so that a new agent takes one choice instead of one per connector. It holds the same as an agent's page: two columns for each connector, and the custom tools.

- **It's copied, not linked.** The agent gets its settings once. After that they belong to the agent, and you can change every one of them.
- **Changing a preset changes no agent.** Changing an agent changes no preset.
- **You can edit, add and delete presets,** and save an agent's present settings as a new one.
- **The page shows what a preset gives** before you press Allow.

Four come with it. In all of them, a connector that isn't off has its Reads on Allow.

| Preset | For | Writes on Allow | Writes on Ask | Writes off | All off |
| --- | --- | --- | --- | --- | --- |
| **Standard** | most agents | Home Assistant, Sonos, Spotify, Linear | most others | | Gmail, Drive, UniFi Protect |
| **Look only** | trying one out | | | code, projects, hosting | everything else |
| **Assistant** | mail, calendar, home | Home Assistant, Sonos, Spotify | Gmail, Calendar, Drive | | code and hosting |
| **Builder** | code and projects | GitHub, Linear | Vercel, Cloudflare | | mail, files, the home |

**Custom, on Ask,** in the columns above that are on Allow:

- **Home Assistant:** locks, covers such as the garage door, and the tools that can call any service, run a script or trigger an automation.
- **GitHub:** deleting a branch, a release, starting or canceling a workflow, and a file straight onto the default branch. Merging isn't one of them.
- **Linear:** deleting, and what goes out to others.
- **Sonos and Spotify:** none.

## An agent that reads Approvals

One of your agents can look after the others for you, such as Akira, which checks every 15 minutes what waits. Approvals has two Reads tools and four Writes tools.

| Tool | What the agent gets |
| --- | --- |
| `approvals_list_pending` | Everything that waits for you: access requests, calls on Ask, plans to start, workers' questions, agents' tasks and questions, suggested changes to specs, specs that you haven't accepted, and what the queue needs you for. Each with who asked, what it is in plain words, since when it waits, and its link. Set `history` to see recently withdrawn, superseded and expired requests |
| `approvals_get_approval` | One of them in full, such as the exact call or a plan with the text of each task. `seen` identifies that version. A withdrawn, superseded or expired request gives its receipt with who ended it and why |
| `approvals_answer` | Answer one waiting item for you using its ID, version and an offered answer |
| `approvals_update` | Replace its own waiting plan request after the tasks or execution settings change |
| `approvals_withdraw` | Take back its own waiting request to start a plan |
| `approvals_withdraw_for_owner` | Ask you each time to take back another agent’s waiting plan request |

- **They start on Off** for every agent and in the presets that come with Agent Tools. You grant each tool from an agent's page. Changing a column alone leaves all six Off.
- **It reads others' words that you haven't approved,** also where its own Reads are off: a mail that another agent wants to send, or a spec that somebody pushed. The row says so. They're marked as data, and that's no protection. So give it to an agent that may do little by itself.
- **It gets no more than you see:** of a secret only its length, and of a file only its size. An agent with `approvals_answer` on Ask or Allow also gets what your page would show before a yes. That includes what's there now and the exact words the requester would get from an approved read.
- **On Ask, you say yes to the words themselves.** The request shows you the whole answer, and the agent gets exactly that one. If something changes in between, you're shown the new answer first.
- **Until your yes, the agent hears only that it waits.** That's the same for something that waits, something that doesn't, and something too long to read. Your page says when there's nothing to say yes to, and then you can only deny it.
- **A watcher can skip unchanged items.** With the detail tool on Allow, send an empty string for `known` on the first pending list. Each entry has an ID, kind, version and `changed` flag. Open every changed item in full. On the next check, send the versions successfully reviewed as a comma-separated string, up to 500 per call. Follow every page and drop items that no longer wait. When the agent can see a live preview that the list cannot verify, the item stays marked changed. A list version never authorizes an answer. Read the item again before answering.
- **The list says what you have to decide:** what a call would change, the service and its question, what a change to a spec takes out and puts in, and what a suggestion would change and why. Long texts are cut there, and are whole in the second tool.
- **An agent can answer for you if you give it `approvals_answer`.** Only you can answer ongoing access requests or authorize publishing a spec draft. On Ask, you see the proposed answer and the exact item before you decide. On Allow, the agent can confirm an offered answer for that item. A worker question takes a written reply. A plan start takes a yes or no. The read shows which choices are offered. **Always allow** also needs your approval of that exact proposed answer in Agent Tools, and the target must still offer it. Only you can grant or approve use of the answer tool and decide requests that require the owner's own approval, such as provisioning an artifact token.
- **A new plan request keeps the tasks and settings it showed at the start.** If they change, you can still read the original but can’t start it. The requesting agent can use `approvals_update` with the latest ID, `seen`, a reason and confirmation. It needs its own sign-in, just as for withdrawal. You get one new request with the current eligible tasks and the same brief. Each request links to the other. Only a fresh approval can start the replacement.
- **You can withdraw a waiting plan request.** Give a reason on the plan page. Agents use the exact ID and `seen` from the read, a reason and confirmation. Only you can authorize a withdrawal on another agent’s behalf. Machine sign-ins can be shared by workers, so neither withdrawal tool accepts them. A changed plan needs a fresh look. If an answer wins the race, it stands.
- **Withdraw plan requests** on your Approvals page previews up to 25 waiting plan requests, filtered by plan and requester. One confirmation uses the same reason for the exact list it showed. The result names what happened to each request. Answers that arrived after the preview still stand.
- **Decided includes Withdrawn, Superseded and Expired.** Each counts once, and none adds to the Waiting badge. Approvals shows the terminal status, who ended it and why. The notification log and Activity keep the same receipt. Expiry uses the existing request deadlines.
- **A withdrawal starts nothing.** A later request gets a new ID. Decided, Activity and the notification log show the withdrawal. A notification already on a device may stay there, and its link shows the result. The encrypted record keeps the plan as shown, who withdrew it and why beyond routine cleanup.
- **An agent cannot answer what it asked for itself.** The check uses the saved agent identity. A plan whose requester was never recorded needs your own answer. A worker cannot give a task it tried and failed two more tries.
- **The answer is for the exact item that was read.** It carries back its ID and `seen`, which also covers the call preview. If the preview can't be made, the read says why and still offers `seenToDeny` for a no. An item that's changed or already answered needs a fresh look. Approvals and Activity show who answered for you, when, and the exact answer. Approvals also keeps what they answered, with secrets and files shown the same way as in the read. The worker gets its answer with the original question or call and the task's text. A written reply to a worker's question or to saved findings from two readers also goes to the next worker on a retry, with who gave it.
- **A call can ask a service's question after an approval.** The question card says who approved the step that led to it. When the CLI receives a delegated answer, it prints who answered, the exact answer, and the original call on standard error. The tool's JSON or file output keeps its usual format.
- **A delegated decision keeps its attribution while it can still be retried and while it appears in Approvals history.** A reply can go out only while the worker still waits for that question. If the worker finished or started waiting for something else before delivery, the old answer reports that the item changed.
- **A reply keeps the exact answer, outcome, and complete task text.** If the original call or question would make the message too long for the worker, the message says where it was shortened and how long it was. The full context stays with the approval.
- **The worker hears who decided and gets its task context.** A task that an agent approved for you says so in its brief. For a tool call, only the verified requester gets the exact answer and original inputs. A worker whose message could not be sent stays waiting. After an hour of failed delivery, Agent Tools tells you once and keeps trying. The Activity row gives the answered item's title or tool and opens that item.
- **A message or suggestion receipt names the agent who answered for you.** A repeated tool call points to its original receipt.
- **A call's outcome and delegated receipt stay available while a worker waits for delivery.** If the outcome is already missing, the worker hears that the call may have run and checks before asking again. A refused reply never goes into the next worker's brief. On Ask, only an answer the item currently offers can reach you as a proposal.
- **After delivery the original requester has an hour to fetch the saved tool result and receipt.** The usual permission checks apply. A worker who reports a pull request during delivery gets the merge decision after delivery settles and they report again. A grant of extra tries credits the person or agent who gave it separately from the approval of the task text.
- **Reading changes nothing of what waits.** What's over by then, such as a call whose connection is another one now, is only left out of the answer. It ends when you open Approvals, or by itself in the background.
- **When a plan waits, it says who asked first:** an agent, a machine, or you with the button on Tasks. For one that has waited since before that was kept, it says that nobody noted it.
- **A long list comes in pages,** so the agent gets to the last thing too, however much waits. That holds also when you answer something between two pages.
- **An agent that signed in from a machine has no proven address.** For it, the list has what it says about itself, and says so, as your pages do.
- A sign-in on a machine that counts as you has both Reads tools. Delegated answers require an agent sign-in.

## An agent that reads Activity or Usage

Activity and Usage are separate Reads permissions. Every tool starts Off for every agent and in every built-in preset. Set each tool individually on the agent’s page. On Ask, you see the whole answer before the agent can read it. On Allow, the agent gets the answer at once.

- `activity_list` reads the call ledger for your agents and machines. It shows the actor, tool, connector, outcome, elapsed time when known, and the linked approval. The recent counts use the same latest 100 call window as Activity. The cursor goes through the retained ledger with the selected filters. Keep using the next cursor until it is null, including when a page is empty.
- `activity_get` reads the same metadata for one call by its Activity ID. These reads exclude recorded inputs, error messages and approval contents.
- `usage_get` reads the provider plan limits and the Usage page's API-equivalent estimates for seven or thirty days, with optional provider and model filters. It reports stale and unavailable data and shows gaps where costs or token counts are unknown.

## An agent that reads Connectors, Agents or Machines

Each read tool starts Off and has its own permission. On Ask, you see the exact answer before the agent gets it. On Allow, the agent can read these details across your account.

- `connectors_list` and `connectors_get` show connection state, missing grants by their dashboard names, and switched-on resources. They distinguish a status probe from permission checks and mark partial availability. A GitHub repo switch is a saved selection. The read can report a repo missing at the last sync.
- `agents_list` shows sign-ins, pauses and active queue workers. `agents_get` shows one agent’s access summary. With an exact tool name it shows that tool’s effective setting, sign-in blocks and saved connection state. Use the connector read to check the service's grants and resource switches.
- `machines_list` and `machines_get` show machine sign-ins, worker capacity, available slots, cordons, drains and worker tasks.

These reads exclude credential values, raw connection responses, and worker prompts.

## Settings an agent can ask you to change

These four tools start Off. You can put each on Ask. Only an MCP agent signed in separately from the worker CLI can make the request. You approve each change yourself in Approvals. Another agent cannot answer it.

- `agents_pause` and `agents_resume` change another agent’s individual pause. They leave permissions and account-wide pauses alone. An agent cannot target itself.
- `connectors_update_settings` switches one GitHub repo on or off by ID and full name. To switch it on, both must match what the installed App sees when you approve. The agent gets no list of other repos. The same tool can turn reads of untested Uptime Kuma versions on or off. Sign-ins, credentials, certificate checks and grants stay on the connector page.
- `notifications_update` changes delivery or sound for an existing browser, or sound for a notification reason. `notifications_list` includes current preferences and device IDs. Register a new browser in that browser.

## Letting an agent in

1. The agent signs in, and you approve it. That only says who it is.
2. It waits on the Agents page and can do nothing.
3. You pick a preset, change what you like, and press **Allow**.
4. It works from its next call.

## Rules that always hold

- **Only you grant permissions.** An agent can answer for you only with the [approval answer tool](#an-agent-that-reads-approvals). A lasting grant still needs your approval of that exact answer. **An agent that may merge on GitHub can merge a change to Agent Tools itself.** Mike accepted that on December 24, 2026.
- **No agent gets more through another than it has itself.** What another agent can have written waits for your yes in Agent Tools, or the agent that reads it asks you. Only you can make an exception, on Allow, and the row says what it means. On Allow for Writes in T3 Code, an agent can start others there, and those can do what you can on that machine. On Allow for Reads in [Approvals](#an-agent-that-reads-approvals), an agent reads all that waits for you. On Allow for Reads in [Activity or Usage](#an-agent-that-reads-activity-or-usage), an agent can read other actors’ names or reported models, respectively, with the rest of that report. No preset comes with these permissions.
- A change counts from the agent's next call. Requests it may no longer make are cancelled.
- A new connector is off for every agent that's already in, until you turn it on.
- A new tool follows its column unless it starts Off or has a stricter limit.
- A disconnected agent stays out. If you let it back in, it starts over with a preset.
- Activity keeps every call that an agent or a machine makes: who, through MCP or the CLI, which tool, and what came of it. Secrets are never in it.
