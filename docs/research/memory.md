# Memory: host one, or build it?

Mike decided on December 25, 2026 what it has to do: one tool to store, one to recall. See [the decision](../decisions.md#december-25-2026). Checked that day on the projects' own pages.

**In short:** build the two tools ourselves, on the database that we have. Look at Hindsight again when recalling isn't good enough.

|                          | [Hindsight](https://github.com/vectorize-io/hindsight)                                                      | [Basic Memory](https://github.com/basicmachines-co/basic-memory) | Ours                              |
| ------------------------ | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------- |
| License                  | MIT                                                                                                         | AGPL                                                             |                                   |
| Runs as                  | One container of 4.5 GB, or 1.4 GB without its own models. Up to 1 GB of memory while idle, 1.5 GB at least | A small program with Markdown files                              | In the site, on our Postgres      |
| Storing costs usage      | Yes, a model takes the facts out of each text. Without a model, it only keeps the text and searches it      | Not that its pages say                                           | No                                |
| Facts that change        | It writes its summary again, and keeps every fact as it was                                                 | Somebody edits the note                                          | The newest counts, with its date  |
| MCP                      | Yes                                                                                                         | Yes                                                              | Yes, as every tool of ours        |
| Page to see and delete   | One to see. Its pages only show deleting through MCP and its API                                            | We only found one in its cloud                                   | Yes                               |
| Which agent may see what | A store for each user, agent or project, strictly apart. By default, one key opens all of them              | Separate projects                                                | Off, Ask, Allow, and by connector |

- **The last line decides it.** A memory about his mail must not reach an agent that may not read his mail. We found none that knows what an agent may read elsewhere.
- **Mem0** is the best known. But its MCP server only runs in its cloud, and the version to host ourselves only ever adds: a new fact stands next to the old one.
- **Claude-Mem,** Apache 2.0, is made for coding agents. Its page doesn't say what happens to a fact that changes.

We need Hindsight, or something like it, when workers don't find what's in there. Then it can work behind the same two tools, and no agent notices.
