# A tool for every call of every API

**Built, and off.** You said on December 25, 2026: "go through every connector and list every potential tool we could add, and ship PRs to add them defaulting them to never. Every connector". More: [the notes for builders](../all-api-tools.md).

Before this, there were 511 tools, made by hand. Your services' APIs have about 7,500 calls. So each connector gets a tool for every call that none of ours makes yet. A program makes them from the service's own description of its API.

| | Made by hand | From the API |
| --- | --- | --- |
| How many | 511 | 5,490 from fourteen services |
| For an agent | The 511 follow their column. A new one is off, too | **Off, until you turn it on** |
| On the CLI | Yes | **For an agent with its own sign-in or Unnamed on a Guarded machine.** Use `agent-tools find-tools <words>` and `agent-tools call-tool <name> --input <JSON>` |
| Its answer | Checked by us | Passed on, without any secret |

Agents still find a tool made by hand first. A sign-in that counts as you can't use API tools because they require permissions you can set for an agent.

## Off until you turn one on

- **Off for every agent:** the ones you have, new ones, and all four presets. A column on Allow changes nothing.
- **Still off after an update.** A call that a service adds or changes stays off, even when an older group setting is on. An individual grant applies to the reviewed version.
- **Either direction opens the same list.** On Agents, open a connector. On Connectors, open an agent. All tools are available together without paging. Category headings put Reads and Writes alongside one another on a computer and one above the other on a phone. Search shows matches throughout the list. Clear it to restore the previous folds.
- **Set one tool at a time.** Each row shows its effective setting. Resetting an override restores the applicable saved group setting or Off. The category headings fold the list and show access counts. They grant nothing.
- **"A repo's rules" on GitHub offers only Off and Ask.** Those calls can remove protections on `main`. Neither **Always allow** nor an [ongoing access request](agent-identities.md#an-agents-own-profile-and-access) can grant Allow.

## Reads or Writes

A short rule sorts them, and what's unsure is a Write.

| The call | Is under |
| --- | --- |
| Only asks for something | Reads |
| Asks, but its title starts with "Run", "Send" or the like | Writes, with "May change something" |
| Everything else | Writes |

Every Write has careful words, the first that fit: **Makes a key, Can cost money, Changes who gets in, Changes protection, Deletes, Sends to other people, May go live, Stops or turns off.** Then its group's words, and otherwise **Not checked by hand.**

**How it's checked:**

- Our own 511 tools are the answer key: where one of them has careful words, the rule must find some for the same call.
- Each pull request lists what the rule decided against the plain reading, and a person reads that: about 150 lines for Cloudflare, the longest.
- A tool under Reads can't send anything but a question.

## What you see in Approvals

1. What it does, in our words: "Change · Spotify · Playlists"
2. The service's own title, its careful words, and "Nobody made this tool by hand"
3. The request itself, and every value, whole. A secret is only its length
4. What's there now, for three of four calls that replace or delete
5. A right that's missing

Nothing is cut. A request that's too long to read doesn't run.

### GitHub repository notifications

The owner adds a classic personal access token in Connectors → GitHub. Only the owner enters it. The owner may choose no expiration or any future date on GitHub. Agent Tools shows the expiry reported by GitHub or “No expiry” and blocks the token when a saved date arrives. GitHub still decides whether the token is valid. Agent Tools verifies the installation owner’s account ID and the exact eight scopes below before saving. A successful notifications read only establishes that GitHub accepted that request.

Of 913 GitHub tools, 44 handmade and 819 generated tools use the App installation, 44 generated tools use the personal token and six retired Source Imports tools refuse every call. The counts describe routing. Each target still depends on the agent’s access and GitHub’s grants. See [the installation permission review](../setup.md#github-installation-permission-review).

| Calls using the personal token | Classic scopes |
| --- | --- |
| List repository notifications and mark them read | `notifications` |
| List stargazers and subscribers | `repo` |
| Authenticated-user Codespaces on a repository or pull request | `codespace` |
| User Projects | `project` |
| User billing reports | `user` |
| Read organization and user Packages, including Docker migration conflicts | `read:packages` |
| Restore packages or versions | `read:packages`, `write:packages` |
| Delete packages or versions | `read:packages`, `delete:packages` |

The installation must match the target account and have a repository switched on. For a repository call the App checks the selected repository’s ID. Each personal-token tool has a reviewed method, path, effect and scope requirement. Approvals show the proposed request without sending a separate preview. Other live tools use the App. Neither credential substitutes for the other.

The agent’s access still decides first. Ask needs a current token before it creates a request. Replacing or disconnecting the token invalidates that approval. Approvals show which credential the tool will use and Activity records which it used alongside the caller.

Routing is tracked in [UPT-501](https://linear.app/uptonm/issue/UPT-501), with enrollment scope verification in [UPT-502](https://linear.app/uptonm/issue/UPT-502) and rollout verification in [UPT-503](https://linear.app/uptonm/issue/UPT-503). GitHub retired the Source Imports endpoints.

## Secrets

**Nobody is shown a password, a key or the value of a variable.** One place takes them out of every answer: by the field's name, by the service's own marks, and by what a value looks like.

**14 calls make a key.** They're in, off, with "Makes a key". Calls that only show one are left out. For now nobody would see that key, and the row says so.

## What doesn't exist

| What | Why |
| --- | --- |
| Signing in as somebody, or changing how somebody signs in | An agent could be you, and approve its own requests |
| A key to your whole account at a service | It can do more than the agent that made it |
| What Agent Tools itself signs in with or runs on | Every other key is behind it |
| A call that names nothing to check, such as a list of all projects in a team | It would show more than what you chose |
| What a tool made by hand does already | Two tools for one thing would only confuse |

Everything else is in, also what costs money or deletes: off, with careful words.

### T3 Code

T3 Code offers 18 Reads and 24 Writes, all Off. T3 Code has one sign-in. A worker you approve can use the access it has on that machine.

Starting, messaging, configuring or answering a worker requires approval each time. The approval shows the project, thread and model by name, the worker's mode, and the full message or question and answer. Approvals for schedule and workflow changes show the work by name. Changes to threads require a worker entry and a mode below Full access. Calls that need a different T3 Code sign-in or a caller running inside a T3 Code thread stay in T3 Code.

## Rights

A tool whose right you haven't given is in, and says which one is missing when it's called. Nobody asks you for one now.

GitHub’s [route counts](#github-repository-notifications) include calls that need a personal token. Cloudflare takes 1,292 of 3,662, and Spotify 51 of 55.

## In which order

1. **The ground, with Spotify.** It's the smallest, and its Writes are on Allow in Standard, so it proves that a new tool stays off there.
2. **Discord, Linear and Google,** then **Vercel and GitHub.**
3. **The ones at home:** UniFi, Protect, Sonos, Beszel, Home Assistant and Uptime Kuma. The last four publish no description, so we write one from what's known.
4. **Cloudflare last, alone.** It has 4,159 calls. Open the service to see its tools, or search for the one you need.

**These wait:** Clerk, for its own spec. Graphite and text to speech, because they run inside the CLI.

## Not decided yet

1. **Should a key that a call makes be kept for you?** Saved encrypted, shown to you once on the request, and never to an agent. Later, another tool could use it unseen. Such a tool would never be on Allow. Claude's pick: yes, after the connectors.
