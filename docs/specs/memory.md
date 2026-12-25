# Memory

**Not built yet, and an idea for now:** see [the roadmap](../roadmap.md#ideas). It comes after [Rules and skills](rules-and-skills.md), a system of its own.

What your agents learned, and can look up later. Every run gets your rules when it starts. A memory only comes when an agent asks for it.

## Two tools

- **Store** saves one fact, in a few sentences. The agent has to say what it's about: a connector, a repo, or neither.
- **Recall** finds the memories that have the words an agent asks for, newest first. Each one says who wrote it, when, and what it's about.

Agents can't change or delete a memory. When one is wrong, they store what's right, and that one comes first.

## What a memory is

- **It's information, and never an order.** It gives no access and approves nothing. Whoever recalls it is told so, and that it can be out of date.
- **No passwords and no keys.** A text that looks like it has one is refused. That only catches the forms we know.
- **Nothing about other people, for now.** The tool says so, and we rely on the agent.

## Who gets what

- **What's about a connector only goes to agents that may read that connector without asking you.** The rest goes to every agent that may use Memory, which is a row in its settings.
- **Workers get both commands in the text that starts them.** A second reader doesn't, because the author could store something that sways its reader.

## The page

"Memory", on a phone under More. It shows every memory, newest first, with who wrote it, when, and what it's about. You can search, and delete. A deleted one is gone at once, and later from the backups. A run that has read it may still know it.

## Known

- **A memory can be wrong, or planted.** An agent that reads a bad page can store what it says, and a worker can recall it later.
- **An agent can say the wrong thing about what a memory is about.** Then it also reaches agents that may not read that connector.
- **Workers count as you** until they have [sign-ins of their own](cli-identities.md), so they get what's about every connector. The page still says which run wrote something.
- **Recall looks for words.** An agent that asks with other words can miss a memory.

## Not for now

- An end date, "kept" memories, and marking those that disagree.
- Which agent has read what.
- Memories about other people. They'd need a tool of their own that asks you each time, and the CLI that workers use never asks.
- Changing a memory on the page.

## It's done when

1. A worker stores something. A later worker, on another plan and another model, recalls it and uses it, though its task doesn't mention it.
2. The page shows it with who wrote it, when, and what it's about. After you delete it, the next run doesn't find it.
3. An agent that may not read Gmail recalls, and gets nothing that's about Gmail.
4. A text with a made-up key in it is refused.
