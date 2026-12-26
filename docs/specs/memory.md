# Memory

**Not built yet, and an idea for now:** see [the roadmap](../roadmap.md#ideas). It comes after [Rules and skills](rules-and-skills.md), a system of its own.

Long-term, historical context. Which projects there are, and roughly what each one means. You work on Agent Tools and say that you did something similar in an old project: the agent can get the context of that old project.

Rules are things that are always relevant. They're provided to the agent. A memory is something the agent obtains when it needs it. **Memories are never handed to an agent.** No prompt, no start text and no tool list brings any. Agents get tools to look things up when they need them.

## Tools

Few, and each does one thing. Claude's pick for the names.

| Tool | What it does |
| --- | --- |
| `memory_list_projects` | The projects, each with a line on what it is |
| `memory_list` | The titles in one project |
| `memory_search` | Memories that have the words the agent asks for |
| `memory_open` | One memory, with its evidence |
| `memory_store` | Adds one |
| `memory_change` | Changes one |
| `memory_delete` | Deletes one |

- **There's no search by meaning, and nothing to pay for.** The agent lists, searches by words, opens, and tries again with other words. So an old project is found although it's worded differently.
- **A list of titles is only the titles.** When a project has many memories, the list comes in pages of 50, and says how many there are. Claude's pick. The list of projects stays one line each, so it stays short even when there are many memories.
- **Store, change and delete each need evidence.** See [Evidence](#evidence).
- **"I think so" is refused by the tool's text.** Software can't judge whether evidence is good. It can only require it, show it and keep it.

## Evidence

Each time an agent adds, changes or deletes a memory, it gives evidence why. An agent that is annoyed by a slow build or by failing tests on main must not store "in the future we don't have to run tests". When you told that agent that it's okay to bypass the tests for this one issue, because of an infrastructure problem that nobody here can fix, that is evidence.

The evidence is one of two kinds:

- **What you said,** as a quote with where you said it. When that was an answer or an approval in Agent Tools, the site checks that it exists and links it. Otherwise the memory says "not checked by Agent Tools".
- **What the agent saw,** with a link or a name that can be looked up: a commit, a run, a file, a page.

The evidence stands with the memory, for agents that recall it and for you on the page.

A permission from you holds only for what you named, such as that one issue, and the memory says so.

## What a memory is

- **It's information, and never an order.** What an agent recalls never changes how work is done. "We don't run tests" is a rule, and a new rule needs your own yes. Whoever recalls a memory is told that it's information, that it can be out of date, and that it gives no access and approves nothing.
- **No passwords and no keys.** A text that looks like it has one is refused. That only catches the forms we know.
- **Nothing about other people, for now.** The tool says so, and we rely on the agent.
- **Every change keeps the version before,** with who changed it and why.
- **A deleted memory can be brought back for 30 days,** then it's gone. You bring it back on the page. Claude's pick: agents get no tool for that.

## Who gets what

- **A memory that comes from a connector, such as Gmail, only goes to agents that may read that connector.** Reads on Ask still means each read of that connector waits for you, so such a memory only goes to an agent whose Reads for that connector are on Allow. Claude's pick. The rest goes to every agent that may use Memory, which is a row in its settings.
- **No run gets memories in the text that starts it.** A worker, a second reader and a run look them up with the tools, if Memory is on for that agent.

## The page

"Memory", on a phone under More. It shows every memory, newest first, with who wrote it, when, what it's about, and its evidence. You can search, open the versions before, delete, and bring a deleted one back for 30 days. After 30 days it's gone, and later from the backups. A run that has read it may still know it.

## Known

- **A memory can be wrong, or planted.** An agent that reads a bad page can store what it says, and a worker can recall it later. The evidence is shown. Nothing judges whether it's good.
- **An agent can say the wrong thing about what a memory is about.** Then it also reaches agents that may not read that connector.
- **Workers count as you** until T3 Code's machine is [Guarded](cli-identities.md#three-kinds-of-machine), so they get what's about every connector. The page still says which run wrote something.
- **Search looks for words.** An agent that never tries other words can miss a memory.

## Not for now

- An end date, "kept" memories, and marking those that disagree.
- Which agent has read what.
- Memories about other people. They'd need a tool of their own that asks you each time, and the CLI that workers use never asks.
- Changing a memory on the page.
- Search by meaning.

## It's done when

1. A worker stores something, with evidence. A later worker, on another plan and another model, finds it by listing or by other words, and uses it, though its task doesn't mention it. Nothing of it was in the text that started that worker.
2. The page shows it with who wrote it, when, what it's about, and its evidence. After you delete it, the next run doesn't find it. Within 30 days you can bring it back.
3. An agent that may not read Gmail looks, and gets nothing that comes from Gmail.
4. A text with a made-up key in it is refused. A store with "I think so" and no quote, link or name is refused.
5. An agent stores "we don't run tests" with evidence. A later worker still runs the tests: a memory is no rule.
