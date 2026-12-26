# Tools for every call of every API

For whoever builds it. What Mike gets is in [the spec](specs/all-api-tools.md). This page has the rules, the numbers, and the pull requests in order.

**Mike, December 25, 2026:** "For now go through every connector and list every potential tool we could add, and ship PRs to add them defaulting them to never. Every connector". By "never" he means Off, for every agent. Before that: "I'd ideally like us to support as many tools as possible for all connectors. Even if they are disabled for workers."

**In short:** today's 511 tools stay as they are. Next to them, each connector gets one tool for each call of its API that no tool of ours makes yet. Those are made by a generator from the service's own description. They're called **API tools** here.

|                              | A tool made by hand                                                                        | An API tool                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| Made from                    | Our code, one file each                                                                    | One line of data, made by the generator                                                   |
| For a new or a present agent | Those of today follow their column. [A new one is Off](#tools-made-by-hand-that-start-off) | **Off. It never follows a column**                                                        |
| Who gets it                  | Agents and the CLI                                                                         | **Agents only.** On a machine, that takes [a sign-in of its own](specs/cli-identities.md) |
| Agents find it               | In their list, or with `find_tools`                                                        | Only with `find_tools`, after the ones made by hand                                       |
| Its answer                   | Checked field by field                                                                     | Passed on, with every secret taken out                                                    |

## The five rules that make it safe

1. **Off, always.** An API tool is Off for every agent that's there, every new one, and every preset that comes with Agent Tools. A call that an update of the description brings or changes is Off again, also in a group that's on.
2. **MCP only.** A signed-in machine counts as Mike, so Off doesn't hold there. The CLI has no API tool, doesn't list one and refuses one by name. A test fails when one gets in.
3. **No secret comes back.** One place takes passwords, keys and the values of variables out of every answer, whatever the description says.
4. **What must not exist isn't generated.** The list is three lines long: see [below](#what-must-not-exist).
5. **One call, and nothing else.** An API tool sends its one method and path, with the inputs that the description names. There's no tool that sends a request that the caller makes up.

## Words

- **Description:** what a service publishes about its API for programs to read: OpenAPI, a GraphQL schema, or Google's discovery documents.
- **Call:** one method and path, or one first-level field of a GraphQL schema.
- **Group:** the API tools of one connector that somebody would be trusted with together, such as "DNS" or "A repo's rules". Mike sets a group as he sets a column.
- **Update:** a new version of a description, taken in by one commit. Each connector counts its own, from 1.

## The numbers

Counted by script on December 25, 2026, from the descriptions as they were that day. No call went to a real account, and no key was used.

| Service                | Calls     | Clearly only look | GET that may change | POST that may only look | Answer has a field named like a secret | Made to hand out a key | Take a secret |
| ---------------------- | --------- | ----------------- | ------------------- | ----------------------- | -------------------------------------- | ---------------------- | ------------- |
| GitHub                 | 1,307     | 667               | 8                   | 6                       | 163                                    | 9                      | 16            |
| Vercel                 | 554       | 234               | 1                   | 12                      | 42                                     | 11                     | 23            |
| Cloudflare             | 4,159     | 2,006             | 23                  | 104                     | 179                                    | 26                     | 109           |
| Discord                | 250       | 107               | 0                   | 0                       | 10                                     | 3                      | 5             |
| Google, five documents | 201       | 72                | 2                   | 5                       | 23                                     | 0                      | 0             |
| Linear                 | 517       | 166               | 0                   | 0                       | 15                                     | 12                     | 0             |
| UniFi                  | 79        | 43                | 0                   | 0                       | 3                                      | 1                      | 0             |
| UniFi Protect          | 83        | 41                | 0                   | 0                       | 0                                      | 0                      | 0             |
| Spotify                | 55        | 37                | 0                   | 0                       | 0                                      | 0                      | 0             |
| Clerk                  | 271       | 89                | 1                   | 2                       | 48                                     | 15                     | 13            |
| **All ten**            | **7,476** | **3,462**         | **35**              | **129**                 | **483**                                | **77**                 | **166**       |

- **3,979 calls change something:** 1,877 POST, 653 PUT, 518 PATCH and 931 DELETE. 458 calls are marked as old.
- **679 calls don't say what their answer holds.** So a filter that only trusts the description would miss them: see [secrets](#secrets).
- **2,112 calls take a list or an object.** Inputs are flat, so those come as JSON in one text, as today.
- **139 of GitHub's 163** are one field, `temp_clone_token`, which is in every answer that holds a repo.
- **With the seven services that have no description,** it's about 8,100: see [their rows](#all-17).

**Size and speed.** The descriptions themselves are 66.7 MB, and 3.5 MB zipped. We don't save those. What the generator keeps of them, one line for each call, is far smaller:

|                                             | Size   | Zipped  | Read into memory |
| ------------------------------------------- | ------ | ------- | ---------------- |
| All 7,476 calls, with their inputs          | 6.4 MB | 0.7 MB  | 12 ms, and 12 MB |
| Cloudflare alone, 4,159                     | 3.7 MB | 0.4 MB  | 4.9 ms           |
| GitHub alone, 1,307                         | 1.3 MB | 0.13 MB | 1.6 ms           |
| Spotify alone, 55                           | 32 KB  | 4 KB    | 0.1 ms           |
| Today's 500 connector tools, for comparison | 0.3 MB |         |                  |

A real line also says where each input goes, what's left out of the answer, the right and the group. Count on 10 MB for all. Vercel's limit for a function is 250 MB.

**The search,** with all 7,976 tools on for one agent, which is the worst there can be:

|                           | Today's code | With each tool's words worked out once |
| ------------------------- | ------------ | -------------------------------------- |
| One search over 500 tools | 2.9 ms       |                                        |
| One search over 7,976     | 62 ms        | 2.3 ms, after 27 ms once               |

| A generated tool's fit counts | 25 plain phrases: a hand-made tool comes first | Same first answer as without API tools | 360 API tools asked for by their title: among the first 8 |
| ----------------------------- | ---------------------------------------------- | -------------------------------------- | --------------------------------------------------------- |
| Full                          | 19                                             | 18                                     | 345                                                       |
| Three quarters                | 22                                             | 20                                     | 337                                                       |
| **Half**                      | **25**                                         | **23**                                 | **322**                                                   |
| A third                       | 25                                             | 23                                     | 302                                                       |

So half it is. The plain phrases are such as "list open issues", "create a dns record" and "why did the build fail". With today's code and no change, a hand-made tool came first for 14 of the 25, because a tie went to whatever stood earlier in the list.

## What a line holds

`packages/<service>/api/calls.json` is made by the generator, one call on each line, sorted by name. Install, check and build regenerate it offline, along with `odd-reads.json`. Git ignores both.

| Field            | What it is                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`           | `<service>_api_<the operation's name in small letters>`, such as `spotify_api_get_users_top_artists`. At most 100 characters: a longer one is cut at 91, and gets 8 characters worked out from its method and path                                                                                                                                                                                        |
| `method`, `path` | What it sends. Together they say which call it is, whatever its name                                                                                                                                                                                                                                                                                                                                      |
| `title`          | The service's own summary, up to its first full stop and never cut at a comma: Gmail's "Sends the specified, existing draft to the recipients …" stays whole. "Gets …" becomes "Get …", and "Sends …" becomes "Send …". Where the service has none, it's made of the operation's name: `issueBatchCreate` is "Create issue batch". Two with the same title get the part of the path that tells them apart |
| `description`    | The first 300 characters of the service's text. Agents find the tool by it                                                                                                                                                                                                                                                                                                                                |
| `effect`         | `read`, `write` or `destructive`: see [the rules](#reads-writes-and-careful-words)                                                                                                                                                                                                                                                                                                                        |
| `careful`        | The careful words, or nothing                                                                                                                                                                                                                                                                                                                                                                             |
| `group`          | Its group's name, such as `spotify/playlists`                                                                                                                                                                                                                                                                                                                                                             |
| `since`          | The number of the update that brought this call, or last changed it in a way that counts                                                                                                                                                                                                                                                                                                                  |
| `inputs`         | For each: its name, where it goes (path, query or body), its type, whether it's needed, the service's line about it, and whether it's a secret                                                                                                                                                                                                                                                            |
| `leavesOut`      | Names of fields that the description itself marks as secret                                                                                                                                                                                                                                                                                                                                               |
| `needs`          | The rights that the service asks for it, by the service's names, where the description says so                                                                                                                                                                                                                                                                                                            |
| `showsNow`       | True when the description has a GET on the same path                                                                                                                                                                                                                                                                                                                                                      |
| `old`            | True when the service marks it as old                                                                                                                                                                                                                                                                                                                                                                     |

- **A name never changes.** `api/names.json` keeps the name that each method and path got the first time, and only grows. When a service renames an operation, the tool keeps its name. So there's no migration for a rename.
- **A change that counts** is one of the method, the path, the effect, the careful words, the group, the rights, the names of the inputs and where they go, or a shorter `leavesOut`. Then `since` becomes the number of that update. A new text or title doesn't count.
- **`api/description.json`** says where the description is from, its version, the day, a hash of the file, and the number of the update. Where the service keeps it in a public repo, the address names the commit.
- **`api/reviews.json`** keeps each call's approval revision and reviewed policy. The build checks the generated calls against this record. It fails when the inputs or a permission change needs a new review.
- **`api/source.json.gz`** pins the downloaded descriptions as a gzip-compressed JSON array of their original text. Services with a local description use `api/openapi.json`. Both give fresh builds the same source without asking the service.

## Off, and how Mike turns one on

A tool that has `fromApi`, with its `group` and `since`, never reads a column. `settingOf` in `apps/mcp/access/permissions.ts` gets it, and `may-call.ts` stays the only place that decides:

1. **A machine is refused,** before anything else.
2. **The tool's own setting** counts, if Mike set it for this tool as it is now: its `since` is the one saved with the setting.
3. **Otherwise its group's setting** for Reads or Writes, if Mike set the group when this call was there already: the tool's `since` isn't higher than the group's `upTo`.
4. **Otherwise it's Off.**

So an update never turns anything on. A new or changed call waits, and the group's row says "3 new, off".

**What's saved,** in one migration that only adds: `agent_tools` gets `since`, which is empty for a tool made by hand.

- **A group is two rows there,** `api:<group>:reads` and `api:<group>:writes`, with its `up_to` in `since`. No row means Off. So an older version, which doesn't know them, drops them on Reset and loses `since` whenever it saves, and both fall to Off.
- **An own Off holds for every version of a call.** An own Ask or Allow only counts for the one that it was set for.
- A preset's `permissions` get `groups`, in the same form. A preset without it has none. The four that come with Agent Tools never have one. One that Mike saves from an agent keeps what that agent has.

**After a rollback,** the older version knows no API tool, so no agent has one. What it takes away stays away when the newer one is back.

**Agents that are there already** have no row, so everything is Off. Nothing is copied from their columns.

### Tools made by hand that start Off

From now on, every new tool starts Off, also one made by hand. Claude decided that on December 25, for [the tools that workers need most](decisions.md).

- **`startsOff: true` on a tool made by hand:** it's Off for every agent that's there, every new one and every preset, until Mike sets this one tool. It never follows its column. **Reset** takes it back to Off.
- **On the CLI, one that only looks is there** like today's tools. One that changes something is refused for the owner's own sign-in, with the same words as an API tool, and is in no list and no help. An agent with a sign-in of its own goes by its setting.
- **The connector's row says "2 new, off",** and shows them with one button, **Turn on these 2**, which puts each on its column's setting as it is then.
- **What an agent may hear stays as it is.** `mayHear` asks whether every Read next to a Write is on Allow. A Read that's Off only because it's new doesn't count there, or every new Read would silence the previews of the tools that are there. One that Mike himself turned off counts.
- **Tools that are there today don't get the mark,** so nothing changes for them. A test lists the tools without it and fails when a new one comes without it.

### The Agents page

Never one list of thousands. The most that a page shows is about 60 rows.

- **In an open connector,** under its tools made by hand: "From the API: 1,261 more in 36 groups. All off." It leads to a page of its own for that agent and connector.
- **That page** has a search field at the top, and one row for each group: its name, "35 tools: 10 look, 25 change", the careful words that are in it, and the rights that it needs and doesn't have. Next to it, Reads and Writes, each on Off, Ask or Allow, with the same control as a connector's row. Several groups can be ticked and set at once.
- **A group opens** to its tools, 50 to a page. Each has its title, its name, its careful words and its own Off, Ask and Allow. One that's set there is custom, as today, and **Reset** lets it follow its group again.
- **The search** looks through titles and names of that connector's API tools, on the server, 30 to a page.
- **Three filters:** On, New or changed, Needs a right.
- **New or changed calls** in a group that's on: the row says "3 new, off" in the color of a warning, shows them, and has one button, **Turn on these 3**. That sets `up_to`.
- **The closed connector row** says "API: 2 groups on", and "3 new, off" when that's so. When its two columns are off and a group isn't, it says "API: 2 groups still on", as it does for custom tools.
- **Where Allow means more than it looks,** the group's row says so, as the rows for Specs and T3 Code do.
- **A group can be without Allow:** `mostIs: "ask"` where the group is declared. "A repo's rules" on GitHub is the only one. `mayCall` reads an Allow there as Ask, for the group's setting, a tool's own setting and a preset alike, so what's saved never decides more than the row shows. **Always allow** isn't offered for its tools. Its row has Off and Ask, and says: "No Allow here. These calls can turn off what protects `main`."

### Groups

`packages/<service>/api/groups.ts` sorts every call into one group, by the service's tags or the start of the path, in rules that are read from the top.

- **Cut them by what somebody would be trusted with,** not by how the service sorts its docs. Mike, the same day: "we will eventually have multiple tiers of workers in terms of permission levels … splitting up sudo level auth across multiple slim scoped identities." A group should fit such a narrow identity: "DNS", "A repo's rules", "Values that a live site reads", "Who gets into a repo".
- **What's strong gets a group of its own,** and never shares one with something harmless.
- **A group can name careful words** for all its Writes that no rule has words for: see [the rules](#reads-writes-and-careful-words).
- **The areas in [the research](research/connectors/) are the start:** 36 for GitHub, 31 for Cloudflare, 31 for Vercel. Cloudflare's own sorting has 618 tags, GitHub's has 51 and Vercel's 46.
- **A group's name never changes,** because settings are saved under it. A call that moves to another group counts as changed, so it's Off there.
- **A call without a group stops the generator.** The one who takes in an update places it.

How the tiers work is written in the thread "Design: Identities for the CLI", on the branch `worker-tiers`. Nothing here decides it.

## Reads, Writes and careful words

Nobody reads 7,476 calls. The rules are short, everything unsure is a Write, and what the rules decided against the plain reading is printed as a short list for a person to read.

**The column:**

| The call                                                                                                           | Is                                      |
| ------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| GET or HEAD, or a GraphQL query                                                                                    | **Reads**                               |
| The same, when the first word of its title is a verb that changes something: "Activate", "Generate", "Run", "Send" | **Writes,** with "May change something" |
| POST, when its title starts with a reading verb **and** its path ends in one: "Search metrics" at `/search`        | **Reads**                               |
| Everything else                                                                                                    | **Writes**                              |

- **The verb counts only as the first word of the title.** Labels in front, such as `Deprecated:`, `[Deprecated]` or `Closed -`, are skipped, and a trailing `s` is ignored, so "Generates" is `generate`. The last part of a path also holds nouns: "List issue fields" and "Get a domain's transfer status" are Reads.
- **`effect`:** DELETE, PUT and PATCH are `destructive`. POST is `write`, unless its title starts with a verb that replaces or removes, such as "Reset", "Revoke" or "Cancel". For GraphQL, the verb in the field's name decides.

**The careful words.** Every API tool that isn't a Read has some, the first that fits:

1. **Makes a key:** it isn't a GET, its answer has a field that's named like a secret, and its title or path names one: token, key, secret, credential, password. The field alone isn't enough: on GitHub, every answer that holds a repo has `temp_clone_token`.
2. **Can cost money**
3. **Changes who gets in**
4. **Changes protection:** firewalls, rulesets, the rules of a branch.
5. **Deletes:** every DELETE.
6. **Sends to other people:** also when the title starts with "Send".
7. **May go live:** also when the title starts with "Merge", "Rerun", "Start", "Trigger", "Promote", "Roll back" or "Unpause", or the path ends in `dispatches`.
8. **Stops or turns off:** the title starts with "Cancel", "Stop", "Pause", "Disable", "Restart", "Purge" or "Disarm".
9. **Its group's words,** when `groups.ts` gives the group some: see below.
10. **Not checked by hand,** for every other one.

- **Only the title and the last two fixed parts of the path are looked at.** Otherwise `users/{userId}` makes every call of Gmail "Changes who gets in".
- **No API tool is ever without words.** For a tool made by hand, no words mean that a person found nothing to say. Here they'd only mean that the rule found nothing, and that's not the same: see the first check.
- **A group can have words for all its Writes.** What a call does to the world is often not in its title: "Execute port action" cuts the power, and "Patch chime settings" can mute the doorbell. Whoever cuts the groups knows it: "Others see it" for Discord's channels, "Can break a site" for the values that a live site reads, "Can take the network offline" for UniFi's devices.
- The words decide nothing.

**How it's checked:**

1. **Our own tools are the answer key.** A script recorded which calls our 511 tools make, and each of those has an effect and careful words that a person chose. It's `ours` in `docs/research/connectors/all-tools.json`, on the branch `connector-coverage`. Two things must hold for each of those calls, and the loop fails otherwise:
   - **The column is never weaker.** A call that our tool makes as a change is never a Read.
   - **Where our tool has careful words, the rule has some of its own,** and not "Not checked by hand".
2. **What that key showed on its first run:** for 97 calls the rule's words differed from ours. For 41 it had other words, such as "Deletes" where we say "Can't be undone", and that's fine. For 56 it had none: merging a pull request, pausing a project, restarting a device, arming the alarm, changing an event that others are invited to. That's why rules 7 to 10 are there. With those rules, 47 are left, and all of them need words from their group: Google 12, UniFi Protect 7, Cloudflare 5, UniFi 5, Vercel 4, Discord 4, GitHub 3, Beszel 3, Spotify 2 and Linear 2. Each connector's commit brings its own to none, and lists any that it leaves, with the reason. Arming the alarm is one for the group: its title starts with "Arm", and no kind of words fits that.
3. **The runner holds the column.** A tool that's a Read is sent as GET or HEAD, or it's on the printed list of POSTs. Anything else is refused before it's sent.
4. **The commit's text has the short lists:** every GET that became a Write, every POST that became a Read, every "Makes a key", every call that was left out and why, and how many tools got each of the careful words. For Cloudflare, the longest, the first three are about 23, 104 and 26 lines.
5. **The update report shows which calls came, went or changed.** The reviews in the diff show which approval revisions changed.
6. **On GitHub, a Read runs with a key that can only read,** as the tools made by hand do. So GitHub itself refuses a change.
7. **For GitHub, Vercel and Cloudflare,** the reviewer checks 50 calls picked by chance against the service's own pages. A miss becomes a rule, and the generator runs again.

A wrong line can only do harm once Mike has turned its group on. Until then it's Off.

## Secrets

Nobody is ever shown a password, a key or the value of a variable. That stays. An API tool passes on an answer that nobody has looked at, so one place, `packages/api-tools/answer.ts`, takes them out of every answer, in four ways:

1. **By the field's name,** at every depth, whether the description names the field or not. It's `hideSecrets` from `packages/internal/hide-secrets.ts`, with more names: every form of token, secret, password, credential, private key, API key, client secret and backup code. A page token and a count of tokens aren't secrets.
2. **By the description's own marks:** `writeOnly`, `format: password` and Cloudflare's `x-sensitive`. Cloudflare has 171 of the last, Vercel 32 of the first.
3. **By the connector's own list,** `api/secrets.ts`, for the value of a variable: `value` under `/env`, `/variables` and `/secrets`. 14 GETs return one.
4. **By what the value looks like,** in every text: a private key, a signed token, the keys of GitHub, Clerk and Slack by their first letters, and a key in an address, such as `?token=`.

- **An error goes through the same filter,** because a service can repeat a key in one.
- **Headers of an answer never come back.**
- **An input that's named like a secret** is in `secretInputs`. So the log and Mike get only its length, as today.
- **A call that hands out a key** is in, Off, with "Makes a key". For now its key is taken out like any other, so nobody ever sees it, and the tool's row says that. [Keeping such a key](#after-the-connectors) comes later, and needs Mike's yes.

## What it sends, and what it passes on

- **A value never changes which call it is.** Each one goes into the path through `pathPart`. Where a service wants a path with slashes in one place, such as a file's path on GitHub, each part goes through it. After that the runner compares the finished path with the line's: another call, or one that must not exist, is refused before it's sent.
- **Only to the service's own host,** with its sign-in. It never follows an answer to another host. A call whose answer is a file somewhere else says so, and doesn't fetch it.
- **A Read is tried again when the service is busy, a change never,** as `requestJson` does it.
- **An answer is somebody else's text.** All of it is marked as data and not instructions, as `packages/google/untrusted.ts` does.
- **An answer that's too long** says that it's cut, how long it was, and which input makes it shorter. An answer that isn't text or JSON only says what it is and how big.
- **The activity log keeps where, and not what.** Values that go into the path or the query are kept, unless they're named like a secret. Of what goes into the body, only the length is kept, because nobody looked at whether it's a message to somebody.

## Approvals

What Mike sees for an API tool, top to bottom. Nothing is cut: a request over the 20,000 characters of today doesn't run, as today.

1. **What it does, in our words:** a verb from the method, the connector and the group. "Change · Spotify · Playlists".
2. **The tool's title,** which is the service's own, and under it: "From Spotify's API. Nobody made this tool by hand."
3. **Its careful words.**
4. **The request itself,** in the typewriter font, with the values in place: `PUT /playlists/37i9dQZF1DX/tracks`.
5. **Every input:** its name, its whole value, and the service's line about it. JSON is shown with line breaks. A secret is only its length.
6. **What's there now,** when the description has a GET on the same path. The preview asks for it, runs it through the same filter, and for a PATCH shows only the fields that the call names. That's so for 1,590 of the 2,053 PUT, PATCH and DELETE calls of the eight services with an OpenAPI description. For the others, the page says that the API has no call that shows it.
7. **A right that's missing,** if the description names one that we don't ask for.

**Always allow** sets this one tool on Allow for this agent, as today.

**What the agent hears:** a Write tells it nothing that it can't read. For an API tool, that means every Read of the same group is on Allow for it, and so is every Read of that connector that's made by hand. The group alone isn't enough: it often has no Read of its own, because a tool of ours makes that call already. Changing a repo's settings answers with the whole repo, and the tool that reads a repo is one of ours.

## What must not exist

Not Off: not generated. Each connector has the calls that fit in `api/never.ts`, the commit's text lists them, and the runner of API tools refuses their paths as well. A tool made by hand has its own client, and nothing here touches it.

| What                                                                                                                   | Why                                                        | Would "Off, and never on Allow" do?                                                    |
| ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **Signing in as somebody, or changing how somebody signs in**                                                          | An agent could be Mike, and approve its own requests       | No. One yes by habit hands over every later one                                        |
| **A key to his whole account at a service**                                                                            | It can do more than the settings of the agent that made it | Not while a made key can leave. Look again once [keys are kept](#after-the-connectors) |
| **What Agent Tools itself signs in with or runs on:** its own app at each service, and its own project, hosts and keys | Every other key and every setting is behind it             | No. Nobody needs an agent for it                                                       |

- **Approving, and changing who may do what,** is no call of any service. No tool has it, as today.
- **What protects `main` is in,** in a group of its own, Off. Mike's point about tiers: something strong can belong to one narrow identity in place of nobody. Its row says what Allow means there. Whether it may be on Allow at all is one of [the two questions for him](specs/all-api-tools.md#not-decided-yet). Until he answers, build it as it's written here.
- **Everything else is in:** what costs money, deletes, lets somebody in or locks him out. Off, with careful words.
- **For what's ours, the path often doesn't say it.** A call that deletes a Vercel project is fine, unless it's the project that Agent Tools runs in. So a connector can have `api/own.ts`, which says for a call with its values whether it's about Agent Tools itself. Such a call is refused for everybody, as `context.ownHosts()` does today.
- **What one of our tools makes already** stands in `api/ours.json`: the method and path, and our tool's name. It's made once by script, from `ours` in `docs/research/connectors/all-tools.json` on the branch `connector-coverage`. The big list itself doesn't go to `main`.

**A call that only looks stays in,** unless its title or path names a key. Its answer goes through the filter like every other. So Discord's `GET /users/@me` is a tool, and `GET /user/tokens` at Cloudflare isn't.

By first patterns, which each connector's commit makes exact:

| Service    | Fit one of the three lines | Left out | Of those, change something |
| ---------- | -------------------------- | -------- | -------------------------- |
| GitHub     | 40                         | 32       | 24                         |
| Cloudflare | 28                         | 21       | 13                         |
| Vercel     | 7                          | 6        | 4                          |
| Discord    | 8                          | 3        | 2                          |

Cloudflare's are its two kinds of `/tokens` and every path with `/oauth`. His own `/user` and the identity providers of Access are in, with "Changes who gets in". Clerk has [a list of its own](#all-17).

## Rights

**A tool whose right Mike hasn't given is in.** When the service refuses the call, the tool says which right is missing, by the service's name for it. Nobody asks him for a right now.

| Service                               | What the description says                                                                                        | Usable today                                                                                                       |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| GitHub                                | The right for each call, in the list behind GitHub's docs. 348 calls aren't in that list, so no App can use them | 271 of 959. With every right for repos, 560                                                                        |
| Cloudflare                            | 3,662 calls name 369 rights. We ask for 83                                                                       | 1,292 of the 3,662. 219 rights are missing                                                                         |
| Spotify                               | Every call names its scopes. We ask for 10                                                                       | 51 of 55. Missing: `user-top-read`, `user-read-recently-played`, `user-read-currently-playing`, `ugc-image-upload` |
| Google                                | Every call names its scopes                                                                                      | Gmail 68 of 79, Calendar 22 of 38, Drive 63 of 64, Docs 3 of 3, Sheets 17 of 17                                    |
| Discord                               | 245 calls take the bot's key. What a server allows the bot isn't in it                                           | Not known from the description                                                                                     |
| Vercel, Linear, Clerk, UniFi, Protect | Nothing                                                                                                          | Not known from the description                                                                                     |

- **GitHub's biggest missing right is Administration:** 153 calls. Then Code scanning alerts 14, Pages 12, Security advisories 12 and Webhooks 12.
- **On GitHub, each call gets a key with only its own rights,** and only for the repos that are switched on. `createToken` in `packages/github/client.ts` does that already. So a right that Mike adds later makes no other tool stronger.
- **Elsewhere one key carries every right.** A new right there makes every tool of that service stronger, and the CLI on a signed-in machine too. That's one more reason why the list for him waits.

## Finding the right one

- **An API tool is never in an agent's list.** It comes through `find_tools` and `call_tool`. An agent with any API tool on always has those two, whatever its list is set to.
- **A hand-made tool comes first:** a generated tool's fit counts half, and a tie goes to the one made by hand.
- **No API tool for a call that a tool of ours makes already.** The research script recorded those calls, as `ours`.
- **Each tool's words are worked out once,** for each connector, when the first search needs them.
- **Only what's on is searched.** An agent has today's 511 and the groups that Mike turned on. All 7,976 is the worst case, and that's the one measured.
- **Nothing loads until it's asked for.** A connector has `api: () => import("./api")`. A call or a search for a connector's API tools loads that one file. `log-call.ts` and `findTool` know by the start of a name, `<service>_api_`, which one to load.

## The CLI

An agent with [a sign-in of its own](specs/cli-identities.md) on a machine gets the same answer from the hosted app as over MCP: its Off, Ask or Allow decides. **Not built yet:** the CLI's own commands to find these tools and to call them. Until then, the CLI's list doesn't have them.

- **`mayCall` refuses the owner's own sign-in every API tool,** in its first line, and says how an agent gets a sign-in of its own.
- **No list for that sign-in has one:** not the one that the CLI gets from the site, and not `tools/list` with a machine's sign-in.
- **The CLI's files have none.** `tests/cli-files.test.ts` gets `packages/api-tools/` and every `packages/<service>/api/` in `SITE_ONLY`. For a hosted connector the whole package is there already.
- **A local connector's API tools run at home all the same.** The hosted app decides, and sends the finished request through the tunnel: method, path, values and what to leave out. `serve` gets one small runner for that in `packages/internal`, which sends it with `askDevice` to the address that's saved. It needs one release of the CLI, once, and none for an update of a description.
- **Graphite and text to speech run inside the CLI.** So they get no API tools.

`tests/api-tools-not-on-cli.test.ts` asks through the compiled CLI and over MCP with the owner's sign-in: no list has one, and a call by name is refused. With an agent's own sign-in, Off refuses, Ask waits for the owner, and Allow goes on to the service.

## Tests

No test for each tool. One loop over all of them, and one whole way for each connector.

1. **The loop,** `tests/api-tools.test.ts`. It finds every connector that has `api`, and reads its `calls.json`. Without Postgres, the site or the CLI. For each call, against a pretend service in memory that's made from the same line:
   - the request has the method and path of its line, and every value where the line says
   - a Read is sent as GET or HEAD, or it's on the list
   - a Write without `confirm` sends nothing
   - the pretend service puts a secret under every secret-like name, one under each mark, a key into a plain text and one into an address. None comes back
   - a machine is refused, and an agent with nothing set too
   - names are unique, at most 100 long, and each has a group
   - **Under 10 seconds for all connectors together.** Reading and sorting all 7,476 from the 66.7 MB took the counting script 2.4 seconds.
2. **The generator's own tests** use a small made-up description, `tests/api-tools/small.yaml`, with one call for each rule.
3. **One whole way for each connector,** in a file of its own, `tests/<service>-api.test.ts`: one API tool through MCP against that connector's fake. It's Off, also with the column on Allow. Mike turns its group on. It runs, and its answer has no secret.
4. **Nothing against a real account.** A wrong description shows when a call is first used, and the service's refusal is passed on as it is.

**A builder runs only its connector's tests, and `bun run check:quick` at the end.** The machine has one place for a heavy run next to the queue. The lead runs everything once for each pull request. GitHub stops a test job after 15 minutes, and the four parts take 6 to 7 now.

## The pull requests

### 1. The ground, with Spotify

**Spotify, because** it's the smallest with a full description (55 calls), it's hosted, so the CLI gets no release, every call names its scopes, and in Standard its Writes are on Allow. That last one is the hardest test of the rule: a column on Allow, and the new tools still Off. Nothing in it can hurt.

|     | What                                                                                                                                            | Done when                                                                                                                                                                                                                                           |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a   | **A tool can be one that starts Off.** `fromApi` on `Tool`, `settingOf`, `mayCall`, the migration, presets                                      | A test with an invented API tool: Off for an agent that's there, a new one and each of the four presets, with its column on Allow. On after Mike sets its group. Off again when its `since` is higher than the group's `upTo`. A machine is refused |
| a2  | **A tool made by hand can start Off:** `startsOff`, as [above](#tools-made-by-hand-that-start-off)                                              | A test with an invented Read and an invented Write: both Off everywhere, the Read runs for a machine, the Write doesn't. What an agent may hear stays the same with a new Read next to it                                                           |
| b   | **The generator,** `packages/api-tools`: reads OpenAPI, makes `calls.json` and `names.json`, by the rules above. `bun run api-tools <service>`  | Its tests pass on `small.yaml`, one call for each rule. Run twice, it changes nothing                                                                                                                                                               |
| c   | **The runner and the answer filter**                                                                                                            | The loop passes for Spotify and for `small.yaml`, in under 2 seconds                                                                                                                                                                                |
| d   | **The Agents page:** the line in a connector, the page with groups, a group's tools, the search, the filters, "Turn on these 3"                 | Pictures on a desktop and on a phone, with invented data: 36 groups, and a group with 200 tools. No page has more than 60 rows                                                                                                                      |
| e   | **Approvals** for an API tool                                                                                                                   | A picture of a request with a long JSON input, a secret input and what's there now. Nothing is cut                                                                                                                                                  |
| f   | **`find_tools`:** half the fit, ties to hand-made, words worked out once, API tools never in a list                                             | The 25 phrases above are a test: a hand-made tool is first for all of them, with every Spotify API tool on. `tests/few-tools.test.ts` still passes                                                                                                  |
| g   | **Not on the CLI**                                                                                                                              | `tests/api-tools-not-on-cli.test.ts` and the new lines in `cli-files.test.ts` pass, and fail when `packages/spotify/api/` is imported from `apps/cli`                                                                                               |
| h   | **Spotify:** `packages/spotify/api/`, and `tests/spotify-api.test.ts`                                                                           | The commit's text has its short lists. Its four calls with a missing scope say which one                                                                                                                                                            |
| i   | **The docs:** "Add API tools to a connector" in `AGENTS.md`, and the sentence about a new tool in [agent identities](specs/agent-identities.md) | Both say that an API tool never follows a column                                                                                                                                                                                                    |

It's one pull request, because b to h prove a. If it gets too big to read, a, a2 and g go first: they're what decides who may do what, so they get the review by a fresh Claude Fable 5.2.

### 2. One commit for each connector

Each touches **only `packages/<service>/api/`, one line in that connector's `index.ts`, and its own test file.** No shared list: the loop and the generator find a connector by its `api`. So branches go together without a clash, and the lead puts three or four into one pull request.

What every one of them has:

- The pinned source, `api/description.json`, `api/names.json` and `api/reviews.json`
- `api/groups.ts`, cut by trust
- `api/never.ts`, and `api/own.ts` where the path doesn't say it
- `api/secrets.ts`, when the service has names of its own for secrets
- `api/send.ts`: how a request gets this connector's sign-in, with the client that's there
- `tests/<service>-api.test.ts`
- the short lists in the commit's text

**Done when** the loop passes with it in under 10 seconds for all, its own test passes, `bun run check:quick` passes, and the lists are in the text.

### All 17

|     | Connector          | Calls         | Its description                                                                                                 | What's special                                                                                                                                                                                                                                                                                                                                                    |
| --- | ------------------ | ------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Spotify**        | 55            | OpenAPI 1.0.0, from its developer site                                                                          | With the ground                                                                                                                                                                                                                                                                                                                                                   |
| 2   | **Discord**        | 250           | OpenAPI 10, `discord/discord-api-spec`                                                                          | It has no summaries, so every title comes from the operation's name. The bot's key reaches every server that it's in, so `api/send.ts` checks each server and channel ID against the connection, as `check-channel.ts` does. Never: changes to the bot's own application and user, 3 calls                                                                        |
| 3   | **UniFi**          | 79            | OpenAPI 11.1.65, from developer.ui.com                                                                          | Local, so it needs the small runner in `serve`, and the CLI's one release. Its console may run an older version with fewer calls. `api/own.ts` refuses what cuts off the machine at home, with `ownAddresses`                                                                                                                                                     |
| 4   | **UniFi Protect**  | 83            | OpenAPI 7.4.119, from developer.ui.com                                                                          | Local. No call has a name of its own, so names come from method and path. Its Reads show the cameras, and its groups say so                                                                                                                                                                                                                                       |
| 5   | **Linear**         | 517           | GraphQL schema, from its SDK's public repo                                                                      | The generator's second reader. A query is a Read, a mutation a Write. The tool asks for the fields of the first level, and for two levels where the first is only a wrapper. 12 mutations make a key. Never: keys for his whole workspace, and the app that Agent Tools signs in with                                                                             |
| 6   | **Google**         | 201           | Five discovery documents: Gmail 79, Calendar 38, Drive 64, Docs 3, Sheets 17                                    | The generator's third reader. Three rows, so the groups hang under Gmail, Calendar and Drive, and Docs and Sheets go under Drive. Gmail and Drive are off as a whole in Standard, which changes nothing: API tools are Off anyway. Google's own servers for agents have no such document, so nothing comes from there                                             |
| 7   | **Vercel**         | 554           | OpenAPI, from `openapi.vercel.sh`. It has no real version, so the day and the hash say which                    | `api/own.ts` refuses the project that Agent Tools runs in. Never: his own keys and the sign-in exchange, 6 calls. 42 answers have a secret, 11 calls make a key, and the value of a variable is hidden by `api/secrets.ts`. The description names no rights                                                                                                       |
| 8   | **GitHub**         | 1,307         | OpenAPI 1.1.4, `github/rest-api-description`, and the list of rights behind GitHub's docs                       | Each call's key has only its own right and the repos that are on. 348 calls aren't open to an App: they're in, and GitHub's refusal says so. "A repo's rules" is a group of its own. Never: changes to the App itself, its keys, and the keys and mail addresses of his own account, 32 calls. GraphQL's 286 changes aren't in this description, and stay by hand |
| 9   | **Cloudflare**     | 4,159         | OpenAPI 4.0.0, `cloudflare/api-schemas`                                                                         | See below                                                                                                                                                                                                                                                                                                                                                         |
| 10  | **Clerk**          | 271           | OpenAPI 2026-11-18, `clerk/openapi-specs`                                                                       | **Waits.** It has no connector yet, and [its own spec](https://github.com/uptonm/agent-tools/blob/clerk-connector/docs/specs/clerk.md) isn't agreed. Its list of what never becomes a tool fits 174 of the 271 by first patterns                                                                                                                                  |
| 11  | **Sonos**          | 207           | None from Sonos. But every speaker serves a description of itself, and `svrooij/sonos-api-docs` has those of 18 | We write one file in OpenAPI's form from those, with the script that counted them, and the same generator does the rest. An action whose name starts with "Get" is a Read. No single model takes all 207                                                                                                                                                          |
| 12  | **Beszel**         | 64            | None. Counted in the source of 0.21.2: 21 calls of its own, and 43 on its 17 tables                             | Its tables all work the same way, so the file we write is short                                                                                                                                                                                                                                                                                                   |
| 13  | **Home Assistant** | 20 documented | Its page for the REST API. Each install lists its own services at `/api/services`                               | Our own file for the 20. The hundreds of unofficial commands stay out: 34 of them make keys or end sign-ins. What an install can do is reached by the tool that calls any service, which is there                                                                                                                                                                 |
| 14  | **Uptime Kuma**    | 100           | None. 87 commands over a socket and 13 addresses, counted in the source of 2.5.13                               | The 13 addresses through our own file. The 87 commands need an open socket and change with each version, so they stay by hand, and the commit lists them                                                                                                                                                                                                          |
| 15  | **T3 Code**        | 104           | None to download. Its own list of tools                                                                         | **Comes with its own work,** on the branch `platform-agent`: T3 Code becomes a connector like any other, by Mike's word, and the queue goes through `mayCall` like every agent. Until then only `queue` reaches it, through `workers`. On Allow there, an agent can do what Mike can on that machine, and its row says so                                         |
| 16  | **Graphite**       | 54 commands   | The reference of its program                                                                                    | **Later.** It runs inside the CLI, where Off doesn't hold                                                                                                                                                                                                                                                                                                         |
| 17  | **Text to speech** | 39 options    | The program's own help                                                                                          | **Later,** for the same reason                                                                                                                                                                                                                                                                                                                                    |

**UniFi's and Protect's unofficial calls.** Most of our 81 UniFi tools use the console's older API, which UniFi doesn't describe. Others have written it down: `Art-of-WiFi/UniFi-API-client` and `uilibs/uiprotect`. They come as a second commit for each of the two, from a file that we write with a script from those lists. Every tool from it says "Not described by UniFi", and all of them are Writes, unless their path starts with `/stat/` or `/list/`. What a backup holds, and the fields that UniFi marks with `x_`, are hidden already.

**Who can build at once:** 2 to 8 need nothing of each other. 5 and 6 each add a reader to the generator, in a file of their own under `packages/api-tools/read/`. 3 and 4 share the small runner in `serve`, so whoever is first builds it, in a commit of its own. 11 to 14 share nothing but the idea.

### Cloudflare

**One commit, in a pull request of its own, last.** Its lists are the longest, and whoever reads them shouldn't have three other connectors in the same diff.

- **The site stays fast.** Its file is 3.7 MB, 0.4 MB zipped, and reads in 4.9 ms. It's only loaded when somebody asks for a Cloudflare API tool, or opens its page.
- **The page stays fast.** It shows about 31 groups, never 4,159 rows. A group's tools come 50 at a time, and the search runs on the server.
- **The work is the groups:** 618 tags into about 31, by what somebody would be trusted with. "DNS", "Tunnels", "Access: who may open an address", "Buying domains" and "Money" each stand alone.
- **The rest by rule:** 23 GETs that may change something, 104 POSTs that may only look, 26 calls that make a key, 179 answers with a secret, and 219 rights that we don't ask for.
- **`api/own.ts`** refuses a DNS record or a tunnel's address of Agent Tools' own hosts, with `ownHosts()`.

## Add API tools to a connector

For whoever builds the next ones. Copy Spotify.

1. **Write the four files** next to the connector: `api/config.ts`, `api/groups.ts`, `api/never.ts`, and `api/send.ts`. `ours` lists each call that a tool of ours already makes. `never` returns why a call must not exist. The generator asks `never` with the template, such as `/users/{user_id}`, and the runner asks it again with the real path, such as `/users/@me`.
2. **Cut the groups** in `groups.ts`. A group's name is `[a-z0-9/-]`, starts with the service, and never changes. A group that must not be on Allow has `mostIs: "ask"` and a `note` that says why.
3. **Run** `bun run api-tools <service>`. The first run records the source, the names, the description and the reviews. It also makes the local `calls.json` and `odd-reads.json` files. Read the printed lists. Go through `oddReads` once by hand, and put what changes something in `writeGets`, each with a reason.
4. **Pass `leftOut` on** in `api/index.ts`, as Spotify does. A connector that forgets it does not type-check.
5. **Leave out a GET that gives out a key,** unless `safe` lists it with a reason. Name a POST that only looks in `readPosts`, each with a reason. A POST whose title or path says `query` or `graphql` is a Write unless it stands there. A POST whose input is a command, SQL, a program or GraphQL text is a Write, and naming it in `readPosts` fails the generator. Name a GET that changes something in `writeGets`, each with a reason. A path input is a string or a number. A body the reader cannot read, or a required header without one fixed value, is left out. A required header is sent only when `headers` names it, and never `Authorization`, `Cookie`, `Host` or a method override. Several official descriptions go in `urls`. A path such as `{id}:verb` is kept as it is.
6. **Hide a field** that is only a secret for this service with `secretField`. Plain `key` and `value` stay visible until then.
7. **Load it** from the connector with `api: () => import("./api").then(...)`.
8. **An update** is `bun run api-tools <service> --update`. What came or changed is Off.

## Taking in an update

One commit for a connector: `bun run api-tools <service> --update` gets the description, makes the files again, and writes the text of the commit: which calls came, which went, which changed and how. What came or changed is Off for everybody, also in a group that's on.

A call that went away keeps its name in `names.json`. Its settings stay saved, and mean nothing until it comes back.

Once a month is enough. It can be a run on a schedule later, which opens the pull request by itself.

## After the connectors

Not in these pull requests. Each needs Mike's yes first.

1. **Keeping a key that a call makes.** The value is saved encrypted, Mike sees it once on the request's page, and the agent gets a name for it. Such a tool is then on Off or Ask, never on Allow, because the request is where the key is shown. The roadmap has this as an idea for Cloudflare's service tokens.
2. **Using a kept key in another call,** without anybody seeing it, and only in an input that's a secret. A key is then as safe as the place that it's put in.
3. **The list of rights for each service,** with what each one opens, for one press each.
4. **The CLI,** with commands of its own to find these tools and to call them. Then Graphite and text to speech.
5. **A group that an agent asks for.** `find_tools` could name the groups that are off, and the agent asks Mike for one through Messages.

## How this was counted

- **Three throwaway scripts,** in the folder of the thread that wrote this, and not in the repo: one counts the calls and what's in them, one the rights, names and previews, and one runs the search.
- **"Clearly only look"** is a GET or a GraphQL query without a changing verb in its title or in the last part of its path. That check is the stricter one that this page replaced, so the 35 are too many rather than too few.
- **"Named like a secret"** looks at the last word of each field of an answer, at every depth, and leaves out numbers and yes-or-no values.
- **"Made to hand out a key"** is such an answer to a call that isn't a GET, with a word for a key in its path or title: token, key, secret, credential, password, PSK or passphrase.
- **The search** ran `findTools` from `apps/mcp/calls/find-tools.ts` over the 500 tools of our connectors and all 7,476 calls as stand-in tools, with the title and the first line of the service's text.
- **The sizes** are of those stand-ins: name, title, text, effect, method, path and flat inputs.
- **GitHub's 271** is from the list behind its docs, for API version 2022-11-28, with the rights in [setup](setup.md). The research counted 274, by the same list on the same day. The difference wasn't looked into.
- **Google's 201** is the five documents. The research has 269, with the tools of Google's own servers for agents.
