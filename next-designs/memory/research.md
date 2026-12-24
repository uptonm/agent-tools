# What the apps do with what we send

Looked up on December 24, 2026. For whoever builds this. Nothing here was tried with Mike's own accounts.

## What an MCP server can send at the start

One text, called `instructions`. Older versions of MCP send it when the client connects, the version of July 28, 2026 when the client asks (`server/discover`), and asking is optional. MCP sets no limit, and [leaves it to each app](https://blog.modelcontextprotocol.io/posts/2025-11-03-using-server-instructions/) whether the model ever sees it. That post also advises against general rules in there, and OpenAI against trying to "change the model's personality". So a rule such as "keep it short" may count for less than one about our tools. That's one more reason for the line.

| App | Does the model see it? | Limit | Source |
| --- | --- | --- | --- |
| Claude Code | Yes | 4,096 characters. 2,048 before v2.1.296, and one report says also for claude.ai connectors after that | [Docs](https://code.claude.com/docs/en/mcp#for-mcp-server-authors), [report](https://github.com/anthropics/claude-code/issues/112121) |
| ChatGPT and Codex | Yes, ChatGPT since May 26, 2026 | None named. "Keep the first 512 characters self-contained" | [Docs](https://developers.openai.com/plugins/build/mcp-server.md), [changelog](https://developers.openai.com/plugins/changelog.md) |
| Claude's chats, web and desktop | No | | [Open issue](https://github.com/anthropics/claude-ai-mcp/issues/93), with tests from July, October and November |
| Muse | Not known | Not known | Nothing found, neither from Meta nor from others |

- **ChatGPT keeps a copy.** Its docs say that Refresh in the app's settings pulls new tools and [server instructions](https://developers.openai.com/api/docs/guides/developer-mode.md). So a changed rule may not arrive by itself.
- **Why 1,500 characters.** With our own few sentences it stays below 2,048. It's also what [ChatGPT's custom instructions](https://help.openai.com/en/articles/8096356-chatgpt-custom-instructions) take on the free plan (5,000 on paid ones), if Mike ever wants to paste the rules themselves.

## Why the line

- In Claude's chats the model first sees only the names of a connector's tools. [Three makers measured](https://github.com/anthropics/claude-ai-mcp/issues/1105) how often the model then uses the connector: in 11 of 36 runs (a copy of the setup, not Claude itself), 31% of chats, and 1 of 20 chats. So Claude won't look in the notes by itself most of the time.
- **The connector's name is part of what the model sees.** For one of them, a name that says what's in it took 31% to 66%. That's free: when Mike adds Agent Tools to Claude, it should be called something like "Agent Tools, my rules and notes".
- A fourth, with a memory connector, put a single sentence into Claude's own instructions. New chats then saved to memory in 3 of 3 cases, and in 0 of 3 without it. That's a small test, for saving only.
- The user's own settings are also the one place where an app expects orders. A rule inside a tool's answer looks like the trick that our own notice warns about.
- Where it goes: Claude under [Settings, Your Claude, Instructions](https://support.claude.com/en/articles/10185728-understanding-claude-s-personalization-features), ChatGPT under Settings, Personalization, Custom instructions. Muse keeps a [Memory file](https://www.meta.com/help/superintelligence/2225571704857152/) that can be edited, and saves what it's told in a chat.

## Files on a machine

- **Claude Code** reads every file in [`~/.claude/rules/`](https://code.claude.com/docs/en/memory#user-level-rules) at each start. The CLI can keep one of its own there, next to Mike's. If a user rule and a project rule conflict, "Claude may follow either one". `/doctor prompt-audit` finds contradictions, also in that folder.
- **Codex** reads one file for all projects, [`~/.codex/AGENTS.md`](https://learn.chatgpt.com/docs/agent-configuration/agents-md.md). The CLI would keep a marked part in it and leave the rest alone. What's closer to the current folder comes later and wins. By default, it stops at 32 KiB.
- `login` and `upgrade` already write the CLI's own skill for both. A changed rule arrives when the CLI next runs on that machine.
- A Claude Code that's also connected over MCP gets the rules twice. That does no harm.

## Skills

- MCP has an official [Skills extension](https://modelcontextprotocol.io/extensions/skills/overview) now: a server lists its skills, and the app loads one when it's needed.
- **Claude** takes them from connectors, in [Claude Code and in chats](https://claude.com/docs/connectors/building/skills) on Pro and up, with exceptions. It can ask before it loads one. It needs the MCP version of July 28, 2026.
- **ChatGPT:** MCP's own [list](https://modelcontextprotocol.io/extensions/client-matrix) says "partial", and the part of OpenAI's docs it links to wasn't there. **Muse:** nothing found. Both get a tool to look skills up instead.

## Deleting

The site's database is at Neon, which can go back in time: [6 hours on the free plan](https://neon.com/docs/postgres/backup-restore/history-window), up to 30 days on others. Which one Mike has wasn't checked. The text of a note must be a private input, so that Activity never has it, and a decided request has to lose it when the note is deleted.

## Not confirmed

1. What Muse does with `instructions`, and with skills.
2. Whether ChatGPT cuts at 512 characters or only weighs the rest less.
3. Whether ChatGPT and Muse follow the line in each chat. The only numbers are for Claude, and small.
4. Whether claude.ai connectors in Claude Code still stop at 2,048 characters.
