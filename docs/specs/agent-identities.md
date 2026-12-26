# Agent identities and permissions

Every connector can read and change things. Agent Tools stands between your agents and your services, and decides who may do what. This spec says who is calling, what that caller may do, and how you set it.

## Who is calling

| Caller | How it's known | What it may do |
| --- | --- | --- |
| **An agent** | It signs in over MCP, and you allow it once | What its own permissions say |
| **The CLI** | The token of a machine you signed in | Everything, as you |

- **You are only you when you signed in yourself.** Clerk can sign others in as you: a person for support, or an agent. Such a sign-in opens nothing here. It can't see a page, press a button, approve anything, or connect a machine or a service.
- **The CLI is you.** Whatever runs it on a signed-in machine counts as you, an agent included. That stays so until the CLI has identities of its own: see [Later](#later-identities-for-the-cli).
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

- **Reads and Writes.** A tool that only looks is under Reads, and every other one is under Writes. Setting a column sets all of its tools, such as Reads on Allow and Writes on Ask. Google counts as three connectors, Gmail, Calendar and Drive, because an agent that plans your day has no need for your mail.
- **Each tool can have its own.** An arrow opens the connector and shows every tool it has, each with its own Off, Ask and Allow.
- **A tool you set there is custom, and stays that way** when you change its column. The closed row says how many are, such as "2 custom", so nothing is hidden behind the arrow. **Reset** lets a tool follow its column again, and **Reset all** does that for all of them.
- **Off has to feel like off.** Custom tools can still be on while their column is off, because "all off except this one" is useful. The row then isn't gray, and says "2 still on" in the color of a warning, also while it's closed. In the open row, one press turns them off too. They stay off if you turn the column on again.
- **A new tool of a connector follows its column.**

### Tools to be careful with

Some tools send something to other people, delete, put something live, unlock, change who gets in, or can't be undone. In the open list, each of them has a few words that say so.

- **The words change nothing by themselves.** They're there for when you choose.
- **A preset can have such a tool on Ask,** in a column that's on Allow. It's custom like any other: you see it on the row, and can change it.
- **A tool never decides by what's in a call.** Where one part of it needs more care, it's two tools: writing a file to a branch, and writing one straight to the default branch.

### From a request

On a request in Approvals, next to Approve and Deny, **Always allow** approves this one, and gives this agent a custom setting: this one tool on Allow. That's the quickest way to end a question that comes too often.

### What stays, whatever you set

- **What nobody is shown:** passwords, keys, and the values of variables.
- **A write tells the agent nothing that its Reads don't.** A request shows you what's there now and what would change. The agent only gets to see that if it may read it.
- **A service can ask you something itself,** as Google does for some changes. That waits in Approvals too, and says who asks.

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

## Letting an agent in

1. The agent signs in, and you approve it. That only says who it is.
2. It waits on the Agents page and can do nothing.
3. You pick a preset, change what you like, and press **Allow**.
4. It works from its next call.

## Rules that always hold

- An agent can't change permissions, its own or another's, and can't approve anything. That means there is no tool for it, and nothing more: **an agent that may merge on GitHub can merge a change to Agent Tools itself.** Mike accepted that on December 24, 2026.
- **No agent gets more through another than it has itself.** What another agent can have written waits for your yes in Agent Tools, or the agent that reads it asks you. Only you can make an exception, on Allow, and the row says what it means. There are three: on Allow for Writes in Specs, an agent's change counts as approved, and every agent builds by it. On Allow for Writes in T3 Code, an agent can start others there, and those can do what you can on that machine. On Allow for Reads in Activity, an agent reads the words that others sent to change something, which you may not have read: see [Activity](#activity). No preset comes with any of them.
- A change counts from the agent's next call. Requests it may no longer make are cancelled.
- A new connector is off for every agent that's already in, until you turn it on.
- When a connector gets a new tool, that follows its column: Reads or Writes, as you set it.
- A disconnected agent stays out. If you let it back in, it starts over with a preset.
- Activity keeps every call that an agent or a machine makes: who, through MCP or the CLI, which tool, and what came of it. Secrets are never in it.

## Activity

Activity keeps every call for 30 days. Its page shows them to you, and one tool shows them to an agent that you allow it: an orchestrator that looks every hour at what's new, what failed and what waits. It's called `activity_list_activity`, and it's off for every agent and in every preset until you turn it on.

- **It lists the calls of all your agents and machines,** the newest first: who, which tool, when, and what came of it. An agent can ask for one agent, one service, one outcome, and only what came since a time.
- **What came of it** is done, failed, or waiting for you. A request that you approved says so, and the call that then ran stands there by itself. A change without a known end is unfinished, because it may have happened.
- **What a change was made with is there as the page shows it.** Private text is only a length, long text only its beginning, and passwords and keys are never in it. A read only says which tool it was.
- **It gets less than the page in three places.** Of an error it only hears the kind, because the text can quote a service that's off for it. It doesn't hear what a call was made with that was refused because the agent may not use that tool. And it doesn't hear a name that isn't a tool's.
- **On Allow, it reads what other agents wrote,** such as the title of an issue or of a task that a worker added, without your yes to those words. The row says so. They're marked as data, but that's a request to a model and no protection. So give it only to an agent that you'd let read all of that.
- **On Ask, it gets none of those words.** You say yes before the answer is there, so you can't have read it. The agent then only hears which tool, when, what came of it, and the ID of the agent or machine. That's so for as long as the tool is on Ask.
- **It only looks.** Reading it changes nothing, not even a request in Approvals whose time is over. No tool changes or deletes what Activity keeps.

## Later: identities for the CLI

What it should do one day, without saying how yet:

- It tells you from an agent.
- One agent on two machines is two agents, such as "Claude Code on Boris" and "Claude Code on the laptop", each with its own permissions.
- It works by the same settings and presets as above.

The hard part: an agent that runs under your user can read whatever you can read there, the CLI's token included. So telling the CLI "I'm an agent" isn't enough, because an agent could leave it out.
