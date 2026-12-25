# Memory

**Not built yet, and an idea for now.** It starts thinner than this, and Mike hasn't agreed to what's left: see [the roadmap](../roadmap.md#ideas).

What all your agents know, whichever app they come from. One page with two halves. On a phone, it's under More.

| | Rules | Notes |
| --- | --- | --- |
| **In short** | Long-term memory | Short-term memory |
| **Who writes them** | You | Agents |
| **When they're read** | Each time an agent starts | When an agent looks something up |
| **When they end** | When you delete them | 90 days after the last check |

## Rules

- **A rule is one sentence.** Together they have at most 1,500 characters, about 250 words, because some apps cut off longer text. The first ones count most.
- **Every rule goes to every agent you allowed.** A rule for one repo belongs in that repo's `AGENTS.md`.
- **Only you change them, and only on the site.** The CLI can't, because agents use it too.
- **An agent can suggest one.** It waits in Approvals without a clock, shows what goes and what comes, and Deny can take a sentence. That's so on Allow too, unlike a change to a [spec](specs-and-artifacts.md), because a rule reaches every agent at once. The tool is called "Suggest a rule", so Allow doesn't promise more.
- **A rule is a request, not a lock.** An agent can forget it. What must never happen belongs in the agent's settings: turn that tool off, or set it to Ask.

### How they reach an agent

No app can be forced to read them. What we found:

| App | How it gets them | How sure |
| --- | --- | --- |
| Claude Code and Codex on your machines | The CLI keeps them in a file that both read at each start | Their docs say so |
| ChatGPT | We send them when it connects. It may keep an old copy | Its docs say so |
| Claude's chats | They ignore what we send, and need your line | Many reports, none from Anthropic's docs |
| Muse | It needs your line | We found nothing about what it reads |

**Your line** is one short text that you paste once into Claude, ChatGPT and Muse. It tells them to ask for your rules at the start of a chat, to look in the notes before they guess, and to save what they learn. The line stays the same when your rules change. A page shows when each agent last got the rules.

### When rules disagree

The closest one wins: first what you say in the chat, then the project's `AGENTS.md` or `CLAUDE.md`, then your rules here. We send that sentence along, because by itself Claude Code may follow either one, its docs say.

## Notes

- **A note is one fact,** in two sentences at most.
- **It carries what a reader needs to judge it:** who wrote it, how that agent knows, when it was last checked, and whether another agent disagrees.
- **How it knows:** it saw it, and where, or it says that you told it. A guess isn't saved.
- **A note is information, never an order.** It gives no access and approves nothing.
- **It goes 90 days after the last check.** An agent that sees it's still true says so, and the 90 days start over. Being looked up doesn't count, or a wrong note that many read would stay forever.
- **An agent can't change another agent's note.** It writes down what it found instead. Agents then get both, and are told to check. The older one goes after 14 days, unless an agent finds it's right.
- **You can** edit a note, delete it, make it a rule, or keep it. A note you keep doesn't go away.

### Which agent gets which note

- A note belongs to the connector it's about. **Only agents that may read that connector get it.** A note about no connector goes to every agent.
- An agent can forget to say where a note comes from. If it looked at mail, calendar, files, cameras or who's home in the hour before, the note belongs there too.
- Whatever uses the CLI as you gets all of them.
- Each agent gets one more row, Memory, with Reads and Writes like a connector. New agents start with both on Allow, and with one custom tool on Ask: saving a note about somebody else.

### What's never saved

- **Passwords and keys.** A note that looks like it has one is refused. Activity says which agent tried, without the text.
- **Anything about other people, unless you say yes.** It's a tool of its own, "Save a note about somebody", and starts on Ask. So each note waits for you in Approvals, for a day. You can change that like any other setting. Agent Tools relies on the agent to pick this tool for such a note. What slips through is under "New this week".

**Delete is for good.** The note is gone at once, and later from the backups. You see which agents have read it: they may remember it, and we can't delete it there.

## Skills

**Skills aren't memory, and have a better home:** files in a private repo of yours called `skills`, like specs. Agent Tools shows them and hands every skill to every agent. The CLI puts them in the skill folders of Claude Code and Codex, Claude can take them from Agent Tools directly, and ChatGPT and Muse look them up.

An agent can suggest a change to a skill. It waits for you like a suggested rule, also on Allow, and your yes saves it to the repo.

## What it needs first

- **Try your line in Claude, ChatGPT and Muse before anything else is built.** If they don't do what it says, rules and notes don't reach them.
- Suggested rules need Approvals that can hold what has no clock.
- Skills need what [Specs](specs-and-artifacts.md) needs: GitHub may read the repo `skills`, and write to it after your yes.
- The file with the rules is written for each user on a machine. So an agent with a user of its own, as in [Who is using the CLI](cli-identities.md), gets its own.

## Not decided yet

- **Whether your apps do what the line says.** In somebody else's small test, Claude did.
- **Whether 90 and 14 days are right.** Look again after three months.
- **How long backups last.** It's 6 hours on Neon's free plan. We didn't check yours.
