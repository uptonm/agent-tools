# Uptime Kuma

18 tools today. They use 19 of the 100 calls in the API. Worth adding: **1 tool,** which changes something. **Covered well.** After a runner puts something online, it can have it watched already.

Read on December 25, 2026. Nothing was tried with a key, and nothing here is decided.

## What we have

**Reads, 9:** Get summary, List monitors, Get monitor, List checks, List certificates, Get page, List incidents, List maintenances, List pages.

**Writes, 9,** with the careful words in brackets: Create monitor (Calls any address), Update monitor (Calls any address), Pause monitor (Silences warnings), Resume monitor, Delete monitor (Can't be undone), Post incident (Others see it), Remove incident (Others see it), Create maintenance (Silences warnings), Delete maintenance (Deletes).

Signed in, agents see every monitor. Without that, only what's on a public status page.

## What the API has beyond that

**How to read it:** "2 of 17" means that our tools use 2 of the 17 calls in that area.

| Area                                 | We use  | What it could do                                                                                                           | Pick                                                                        |
| ------------------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Signing in, and keys**             | 2 of 17 | Sign in, change the password, turn off the second step, make a key                                                         | **Never.** It hands out a key, or locks him out. Our code only signs in     |
| **Tunnel to the internet**           | 0 of 5  | Put Uptime Kuma online                                                                                                     | **Never.** Opens it to the internet                                         |
| **Monitors**                         | 6 of 11 | List, add, change, pause, delete. New: watch more kinds of things, such as a container, a DNS name or a value in an answer | **Add.** Our tool knows four kinds: a page, a word on it, a ping and a port |
| **What happened**                    | 0 of 7  | List the checks and failures. Also: numbers for a chart, throw away old ones                                               | **Have it.** Throwing away can't be undone                                  |
| **Maintenance**                      | 4 of 11 | Plan one, see and delete it. Also: pause one, repeat it every week                                                         | **Have it.** Repeating is left out on purpose                               |
| **Incidents**                        | 4 of 7  | Post one on a status page, take it down. Also: change one                                                                  | **Have it.** Covers the usual                                               |
| **Status pages**                     | 3 of 8  | See them. Also: make, change and delete one                                                                                | **Better not.** Left out on purpose. Others see them                        |
| **Tags**                             | 0 of 7  | Sort monitors by tag                                                                                                       | **Only if he uses it.** Left out on purpose                                 |
| **Where alarms go**                  | 0 of 5  | Add, change and delete them, send one to try it                                                                            | **Better not.** Left out on purpose. Most of them hold a key                |
| **Ways to reach what's watched**     | 0 of 9  | Add a proxy, a Docker machine or a browser                                                                                 | **Better not.** Whoever adds one decides what Uptime Kuma talks to          |
| **Settings and database**            | 0 of 5  | Change settings, clean up                                                                                                  | **Better not.** One of them turns off the sign-in                           |
| **Small pictures and signs of life** | 0 of 8  | A picture with "up" for a page, and an address that a program calls to say that it still runs                              | **Only if he uses it.** That address is a key                               |

## What I'd add

| Tool                                                 | Column | Careful words     | Needs   |
| ---------------------------------------------------- | ------ | ----------------- | ------- |
| Add a monitor for a container, a DNS name or a value | Writes | Calls any address | nothing |

**When:** What changes something comes once workers have sign-ins of their own, [step 5](../../roadmap.md#by-hand-in-this-order). That's in [the decisions](../../decisions.md#december-25-2026), as Claude's pick.

**It's one tool more,** and not a change to the one that's there. A container needs a Docker machine that he added in Uptime Kuma before.

**When it goes down,** Uptime Kuma tells whatever he set up there. That's his, and no agent changes it.

## What would help runners most

Only one. More would be padding.

|     | Tool                                                     | Without it                                                                                                 |
| --- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1   | **Add a monitor for a container, a DNS name or a value** | He clicks it together in Uptime Kuma. With our tools, only a page, a word, a ping or a port can be watched |

What's left to him follows from what our tools can't do. Nobody asked him yet how often it happens.

## How this was counted

- **Our side:** a script looked in our code for the name of each command, and took the addresses from our own tests, where all 18 tools ran.
- **Uptime Kuma's side:** I found no official list. So a script counted in the source of version 2.5.13, from December 1, 2026: 87 commands and 13 addresses. The commands are what its own pages use, so an update can change them.
- What Uptime Kuma sends by itself after the sign-in, such as the list of monitors, isn't counted.
