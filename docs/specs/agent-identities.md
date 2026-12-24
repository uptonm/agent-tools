# Agent identities and permissions

Every connector can read and change things. Agent Tools stands between your agents and your services, and decides who may do what. This spec says who is calling, what that caller may do, and how you set it.

## Who is calling

| Caller | How it's known | What it may do |
| --- | --- | --- |
| **An agent** | It signs in over MCP, and you allow it once | What its own permissions say |
| **The CLI** | The token of a machine you signed in | Everything, as you |

- **The CLI is you.** Whatever runs it on a signed-in machine counts as you, an agent included. That stays so until the CLI has identities of its own: see [Later](#later-identities-for-the-cli).
- **One agent is one app that signed in,** such as Muse, or Claude. It has one entry on the Agents page, one set of permissions and one history.
- **Chats, threads and subagents aren't agents of their own.** They share the permissions of the app they run in. If the app says which one made a call, Activity shows it.
- **A name proves nothing.** An agent picks its own, so its page always shows the address that got your approval next to it.

## What an agent may do

You choose **one level per connector, for each agent.** It counts for everything in that connector: Allow for GitHub means Allow in every repo. Google counts as three, Gmail, Calendar and Drive, because an agent that plans your day has no need for your mail.

| Level | Looks | Changes |
| --- | --- | --- |
| **Off** | no, and it doesn't see the tools | no |
| **Look** | yes | no |
| **Ask** | yes | each change waits for you in Approvals |
| **Allow** | yes | yes |

**Some changes ask every time, even on Allow.** No level and no preset turns that off. It's what sends something to other people, deletes, shares, opens or unlocks something, puts something live, changes who can get in, or can't be undone.

- **Merging doesn't ask on Allow,** and neither does the rest of the work on code: branches, pull requests, reviews, comments, issues, and running a build again. On Ask, all of it waits for you.
- **What still asks on GitHub:** deleting a branch, a release, starting or canceling a workflow, and a file that goes straight onto the default branch.

**Looking never asks.** What an agent shouldn't see is set to Off. What nobody is shown stays hidden at every level: passwords, keys, and the values of variables.

## Presets

A preset is a starting point, so that a new agent takes one choice instead of one per connector.

- **It's copied, not linked.** The agent gets its levels once. After that they belong to the agent, and you can change every one of them.
- **Changing a preset changes no agent.** Changing an agent changes no preset.
- **You can edit, add and delete presets,** and save an agent's present permissions as a new one.
- **The page shows what a preset gives** before you press Allow.

Four come with it:

| Preset | For | In short |
| --- | --- | --- |
| **Standard** | most agents | Home Assistant, Sonos and Linear on Allow, most others on Ask, Gmail, Drive and Protect off |
| **Look only** | trying one out | Look for code, projects and hosting, everything else off |
| **Assistant** | mail, calendar, home | Gmail, Calendar and Drive on Ask, Home Assistant and Sonos on Allow, code and hosting off |
| **Builder** | code and projects | GitHub, Vercel, Linear and Cloudflare on Ask, Gmail, Drive and the home off |

## Letting an agent in

1. The agent signs in, and you approve it. That only says who it is.
2. It waits on the Agents page and can do nothing.
3. You pick a preset, change what you like, and press **Allow**.
4. It works from its next call.

## Rules that always hold

- An agent can't change permissions, its own or another's, and can't approve anything. That means there is no tool for it, and nothing more: **an agent with GitHub on Allow can merge a change to Agent Tools itself.** Mike accepted that on December 24, 2026.
- A change counts from the agent's next call. Requests it may no longer make are cancelled.
- A new connector is off for every agent that's already in, until you turn it on.
- When a connector learns something new, the level you chose counts for that too. What's risky to change still asks every time.
- A disconnected agent stays out. If you let it back in, it starts over with a preset.
- Activity keeps every call that an agent or a machine makes: who, through MCP or the CLI, which tool, and what came of it. Secrets are never in it.

## Later: identities for the CLI

What it should do one day, without saying how yet:

- It tells you from an agent.
- One agent on two machines is two agents, such as "Claude Code on Boris" and "Claude Code on the laptop", each with its own permissions.
- It works by the same levels and presets as above.

The hard part: an agent that runs under your user can read whatever you can read there, the CLI's token included. So telling the CLI "I'm an agent" isn't enough, because an agent could leave it out.
