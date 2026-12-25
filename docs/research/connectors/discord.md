# Discord

18 tools today. They use 21 of the 250 calls in the API. Worth adding: **1 tool,** which only looks. Discord is a place to tell people something. It hardly helps to build anything.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 5:** List channels, List threads, Get messages, List pins, List emojis.

**Writes, 13,** with the careful words in brackets: Send message (Sends to other people), Reply to message (Sends to other people), Send file (Sends to other people), Edit message (Others see it), Delete message (Can't be undone), Add reaction, Remove reaction, Pin message (Others see it), Unpin message (Others see it), Create thread (Others see it), Update thread (Others see it), Create channel (Others see it), Update channel (Others see it).

Everything happens as a bot, in the one server that he connected. When an agent needs him, it doesn't write here: he's reached through [Agent Tools' own notifications](../../specs/messages.md) and nothing else.

## What the API has beyond that

**How to read it:** "5 of 5" means that our tools use 5 of the 5 calls in that area.

| Area                                          | We use  | What it could do                                                                                                   | Pick                                                                                                         |
| --------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| **Search**                                    | 0 of 3  | New: search all messages of the server by words, person, channel or date. Also: search threads and members by name | **Add.** Only messages. A runner finds what was said before without reading channel after channel            |
| **Messages**                                  | 5 of 5  | Read, send, answer, change and delete its own                                                                      | **Have it.** Changing or deleting what others wrote is left out on purpose                                   |
| **Many messages at once, and other channels** | 0 of 5  | Delete up to 100 at once, pass a post on to other servers, show that it's typing                                   | **Never.** Deleting many can't be undone, and passing on reaches strangers. Typing is only for show          |
| **Reactions**                                 | 2 of 6  | Add and take back its own. Also: see who reacted, take away those of others                                        | **Have it.** How many reacted shows with each message                                                        |
| **Pins**                                      | 3 of 6  | List, pin, unpin                                                                                                   | **Have it.** Complete. Three of the calls are the old way to do the same                                     |
| **Threads**                                   | 4 of 12 | List, start, archive, lock. Also: private ones, and who follows one                                                | **Have it.** Private ones are left out on purpose                                                            |
| **Polls**                                     | 0 of 2  | End a poll and see who voted for what                                                                              | **Only if he uses it.** Our tools can't start one either. For a decision, Agent Tools asks him itself        |
| **Channels**                                  | 4 of 5  | List, make, rename. Also: sort them                                                                                | **Have it.** Covers the usual                                                                                |
| **Deleting a channel**                        | 0 of 1  | Delete a channel with everything in it                                                                             | **Never.** Can't be undone. Left out on purpose                                                              |
| **Who may do what**                           | 0 of 18 | See roles and rights, make and give roles, change who sees a channel                                               | **Never.** Can make somebody an admin, or lock him out. Only the names of the roles would be harmless        |
| **Members and bans**                          | 0 of 28 | See, remove and ban people, filter messages                                                                        | **Never.** Left out on purpose. Seeing all members needs a right that he turned off                          |
| **Invitations**                               | 0 of 12 | Make a link that lets somebody in, see and delete such links                                                       | **Never.** It lets somebody in                                                                               |
| **Webhooks**                                  | 0 of 20 | Make an address where anybody can post as anybody, post there, delete it                                           | **Never.** The address is a key. Left out on purpose                                                         |
| **The server itself**                         | 1 of 21 | See its name, change its settings, see who changed what, copy its setup                                            | **Better not.** The settings are his. The list of who changed what needs a new right, and helps nobody build |
| **Emoji, stickers and sounds**                | 1 of 25 | List the server's emoji. Also: add and delete emoji, stickers and sounds                                           | **Have it.** A bot can react with what's there                                                               |
| **Events and voice**                          | 0 of 20 | Plan an event, see and move who's in a voice channel                                                               | **Only if he uses it.** Nothing in our docs uses them                                                        |
| **Private messages**                          | 0 of 3  | Write to one person                                                                                                | **Better not.** Left out on purpose: tools stay in the one server that he connected                          |
| **The bot's own account and sign-ins**        | 1 of 16 | See and rename the bot, leave a server                                                                             | **Better not.** Setup, not a tool. Our tools only look up who the bot is                                     |
| **Commands, buttons and the app**             | 0 of 26 | Give the bot its own commands, answer to buttons, change the app                                                   | **Better not.** That's a bot that somebody talks to, so a program and not a tool                             |
| **Selling and games**                         | 0 of 16 | Sell things in Discord, rooms for players                                                                          | **Never.** Money, and made for game makers                                                                   |

## What I'd add

| Tool                              | Column | Careful words | Needs              |
| --------------------------------- | ------ | ------------- | ------------------ |
| Search all messages of the server | Reads  | none          | one try, see below |

**When:** after [step 5](../../roadmap.md#by-hand-in-this-order). It only looks, but it shows what people wrote to each other. What sees private things waits until workers have sign-ins of their own. That's in [the decisions](../../decisions.md#december-25-2026), as Claude's pick.

**One try first:** our setup guide says that Discord doesn't offer a search to a bot everywhere. [Its docs](https://docs.discord.com/developers/resources/message#search-guild-messages) now have one for bots. It needs the right to read old messages and the switch **Message Content Intent**, and our guide asks for both. The first search in a server can fail with "try again later" while Discord sorts its messages.

## What would help runners most

Only two. More would be padding.

|     | Tool                                    | Without it                                                                                                                                                                                          |
| --- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Search all messages of the server**   | He looks for the message in Discord himself and copies the link. Or the agent reads one channel after the other, page by page                                                                       |
| 2   | **Show the cards that other bots post** | A change to a tool that's there, so not counted as new. Services often post their alarms as a card. Our tool leaves cards out, so such a message comes back without its text, and he has to copy it |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script ran each of the 18 tools in our own tests, against the pretend Discord, and wrote down every call. It then looked each one up in the description.
- **Discord's side:** its own OpenAPI description, version 10, from `discord/discord-api-spec` on GitHub, last changed on December 22, 2026. One count for each path and method. Discord calls it a preview.
- Voice and live events go over a socket. The description doesn't have those, so they aren't counted.
