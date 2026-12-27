# Agent identities and permissions

Every connector can read and change things. Agent Tools stands between your agents and your services, and decides who may do what. This spec says who is calling, what that caller may do, and how you set it.

## Who is calling

The site can show a page's title and loading state while the server gets its data. The server checks who can see each page before it reads the owner's data. The browser can prepare the route ahead of a visit. The page reads the current decisions and permissions when it opens.

| Caller | How it's known | What it may do |
| --- | --- | --- |
| **An agent** | It signs in over MCP, and you allow it once | What its own permissions say |
| **The CLI, with your sign-in** | The token of a machine that you count as yourself | Everything, as you |
| **The CLI, with an agent's sign-in** | A token of its own, which you allow once. Without a name, it's Unnamed | What its own permissions say |

- **You are only you when you signed in yourself.** Clerk can sign others in as you: a person for support, or an agent. Such a sign-in opens nothing here. It can't see a page, press a button, approve anything, or connect a machine or a service.
- **The CLI is whoever its sign-in says.** With one that counts as you, whatever runs it is you, an agent included. An agent on a machine can have one of its own, and a machine can have none that counts as you: see [Who is using the CLI](cli-identities.md).
- **One agent is one app that signed in,** such as Muse, or Claude. It has one entry on the Agents page, one set of permissions and one history.
- **Chats, threads and subagents aren't agents of their own.** They share the permissions of the app they run in. If the app says which one made a call, Activity shows it.
- **A name proves nothing.** An agent picks its own, so its page always shows the address that got your approval next to it.

## What an agent may do

**Every tool is set to Off, Ask or Allow, for each agent. What you see is what happens.** No rule stands behind it: a tool on Allow never asks, whatever it does.

| Set to | What the agent gets |
| --- | --- |
| **Off** | It doesn't see the tool |
| **Ask** | Each call waits for you in Approvals |
| **Allow** | It runs at once |

### Two columns for each connector

- **Reads and Writes.** A tool that only looks is under Reads, and every other one is under Writes. Every tool has its own row, and you can find a tool by name, title, or service. The column switches set defaults for the tools made by hand, such as Reads on Allow and Writes on Ask. Google counts as three connectors, Gmail, Calendar and Drive, because an agent that plans your day has no need for your mail.
- **Each tool can have its own.** An arrow opens the connector and shows every tool it has, each with its own Off, Ask and Allow.
- **A tool you set there is custom, and stays that way** when you change its column. The closed row says how many are, such as "2 custom", so nothing is hidden behind the arrow. **Reset** lets a tool follow its column again, and **Reset all** does that for all of them.
- **Off has to feel like off.** Custom tools can still be on while their column is off, because "all off except this one" is useful. The row then isn't gray, and says "2 still on" in the color of a warning, also while it's closed. In the open row, one press turns them off too. They stay off if you turn the column on again.
- **A new tool of a connector follows its column.** An API tool never does: it stays Off until you turn it on. T3 Code's cached usage read also starts Off until you turn it on.

### Which repos they reach

**You pick the GitHub repos that Agent Tools gets to,** with a switch for each on GitHub's page under Connectors. That counts for everybody alike: every agent, your machines, Specs and Tasks. What one agent may do in them is still its two columns.

- **A repo is off until you turn it on,** also one that's new on GitHub. With none on, nothing on GitHub can be read or changed. No list never means all of them.
- **Some were on from the start,** when these switches came: the repos where you had approved a spec, and those of the projects in your queue. Those were in use already. All others started off, and so did one that GitHub didn't show any more.
- **Each key that we ask GitHub for only opens the repos that are on,** and one for a change only the repo that it's about. So GitHub itself refuses the others. A public repo of yours is the exception, because GitHub shows it to everybody: Agent Tools refuses it by itself while it's off.
- **Public repos of other people can be read,** as on GitHub without a sign-in. They can't be changed.
- **What's off is refused with the name of that page.** It sounds the same for a repo that isn't there, so nobody finds out by asking what else you have.
- **It counts from the next call.** One that you approved earlier is looked at again when it runs.
- **Only you change it, on that page.** No agent, no tool and no command can, and nobody can suggest it.
- **GitHub's own list is the outer wall.** A repo that you didn't give the App isn't on the page, and a link there leads to where you add it.
- **Specs of a repo that you turn off are gone from the list at once,** the approved ones too. Turn it on again, and they're back with what you had approved.
- **In Tasks, nothing starts and nothing is merged in a repo that's off.** The page says so. It's no failed try, and it goes on by itself once the repo is on. A worker that's on a task there goes on to its end and can still report. Its pull request waits.
- **A repo that GitHub doesn't show any more isn't on for Tasks,** even while its switch is still on. A new repo with the same name starts off. When the App sees the old one again, it's on as before. After 30 days the switch goes too. On Connectors it stays, so you can switch it off.
- **A worker isn't held by this list yet.** It runs on T3 Code's machine and uses your own GitHub sign-in there, which gets to all of your repos. That ends when workers get [a sign-in of their own](tasks.md#what-isnt-built).
- **Disconnecting GitHub, or connecting another account, empties the list.**

### Tools to be careful with

Some tools send something to other people, delete, put something live, unlock, change who gets in, or can't be undone. In the open list, each of them has a few words that say so.

- **The words change nothing by themselves.** They're there for when you choose.
- **A preset can have such a tool on Ask,** in a column that's on Allow. It's custom like any other: you see it on the row, and can change it.
- **A tool never decides by what's in a call.** Where one part of it needs more care, it's two tools: writing a file to a branch, and writing one straight to the default branch.

### From a request

Open a request to see why it asks, what the call will do and which inputs it will use. The response section shows what each choice does. Answering opens the next waiting request, and Decided keeps the outcome.

On a request in Approvals, next to Approve and Deny, **Always allow** approves this one, and gives this agent a custom setting: this one tool on Allow. That's the quickest way to end a question that comes too often.

**Provision artifact storage** offers Off and Ask. Every run requires your approval, so this request has no **Always allow** button. See [provisioning storage credentials](specs-and-artifacts.md#provisioning-storage-credentials).

### What stays, whatever you set

- **What nobody is shown:** passwords, keys, and the values of variables.
- **A write tells the agent nothing that its Reads don't.** A request shows you what's there now and what would change. The agent only gets to see that if it may read it.
- **A service can ask you something itself,** as Google does for some changes. That waits in Approvals too, and says who asks.

## The Agents roster

The roster shows each sign-in’s origin, state, last use, and access. It lists what the agent reads or writes without asking, and what it asks about before writing. An agent’s page has its saved permissions by service, its sign-in details, and recent access. A waiting sign-in gets access only when you choose its settings. Other sign-ins keep theirs.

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

One of your agents can look after the others for you, such as Akira, which checks every hour what waits. Approvals has two Reads tools and one Writes tool:

| Tool | What the agent gets |
| --- | --- |
| `approvals_list_pending` | Everything that waits for you: calls on Ask, plans to start, workers' questions, agents' tasks and questions, suggested changes to specs, specs that you haven't accepted, and what the queue needs you for. Each with who asked, what it is in plain words, since when it waits, and its link |
| `approvals_get_approval` | One of them in full, such as the exact call or a plan with the text of each task. `seen` identifies that version |
| `approvals_answer` | Answer one waiting item for you using its ID, version and an offered answer |

- **They start on Off** for every agent and in the presets that come with Agent Tools. You grant each tool from an agent's page. Changing a column alone leaves all three Off.
- **It reads others' words that you haven't approved,** also where its own Reads are off: a mail that another agent wants to send, or a spec that somebody pushed. The row says so. They're marked as data, and that's no protection. So give it to an agent that may do little by itself.
- **It gets no more than you see:** of a secret only its length, and of a file only its size. An agent with `approvals_answer` on Ask or Allow also gets what your page would show before a yes. That includes what's there now and the exact words the requester would get from an approved read.
- **On Ask, you say yes to the words themselves.** The request shows you the whole answer, and the agent gets exactly that one. If something changes in between, you're shown the new answer first.
- **Until your yes, the agent hears only that it waits.** That's the same for something that waits, something that doesn't, and something too long to read. Your page says when there's nothing to say yes to, and then you can only deny it.
- **The list says what you have to decide:** what a call would change, the service and its question, what a change to a spec takes out and puts in, and what a suggestion would change and why. Long texts are cut there, and are whole in the second tool.
- **An agent can answer for you if you give it `approvals_answer`.** On Ask, you see the proposed answer and the exact item before you decide. On Allow, the agent can confirm an offered answer for that item. A worker question takes a written reply. A plan start takes a yes or no. The read shows which choices are offered. **Always allow** also needs your approval of that exact proposed answer in Agent Tools, and the target must still offer it. Only you can grant or approve use of the answer tool and decide requests that require the owner's own approval, such as provisioning an artifact token.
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

## Letting an agent in

1. The agent signs in, and you approve it. That only says who it is.
2. It waits on the Agents page and can do nothing.
3. You pick a preset, change what you like, and press **Allow**.
4. It works from its next call.

## Rules that always hold

- **Only you grant permissions.** An agent can answer for you only with the [approval answer tool](#an-agent-that-reads-approvals). A lasting grant still needs your approval of that exact answer. **An agent that may merge on GitHub can merge a change to Agent Tools itself.** Mike accepted that on December 24, 2026.
- **No agent gets more through another than it has itself.** What another agent can have written waits for your yes in Agent Tools, or the agent that reads it asks you. Only you can make an exception, on Allow, and the row says what it means. There are two: on Allow for Writes in T3 Code, an agent can start others there, and those can do what you can on that machine. On Allow for Reads in Approvals, an agent reads all that waits for you: see [below](#an-agent-that-reads-approvals). No preset comes with either.
- A change counts from the agent's next call. Requests it may no longer make are cancelled.
- A new connector is off for every agent that's already in, until you turn it on.
- When a connector gets a new tool, that follows its column: Reads or Writes, as you set it.
- A disconnected agent stays out. If you let it back in, it starts over with a preset.
- Activity keeps every call that an agent or a machine makes: who, through MCP or the CLI, which tool, and what came of it. Secrets are never in it.
