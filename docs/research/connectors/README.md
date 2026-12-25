# What each connector could do beyond what it does

Mike asked for it on December 25, 2026: for each connector, the tools that we have and the ones that its API would allow. So that runners need him less.

**511 tools today. I'd add 55:** 31 that only look and 24 that change something. Nothing here is decided.

## All of them, sorted by how much new tools would help runners

| Connector                           | Tools today | Calls in the API | I'd add | The most useful one                                  |
| ----------------------------------- | ----------- | ---------------- | ------- | ---------------------------------------------------- |
| [GitHub](github.md)                 | 44          | 1,307            | 17      | Mark a draft as ready, or back                       |
| [Vercel](vercel.md)                 | 23          | 554              | 6       | Read the logs of the live site                       |
| [Linear](linear.md)                 | 34          | 517              | 8       | Get a picture or file from an issue                  |
| [T3 Code](t3-code.md)               | 0           | 104 ¹            | 4       | See what a worker is doing                           |
| [Beszel](beszel.md)                 | 22          | 64 ³             | 3       | Read the log of a service                            |
| [Cloudflare](cloudflare.md)         | 55          | 4,159            | 3       | See who changed what in the account                  |
| [UniFi](unifi.md)                   | 81          | 79 ³             | 3       | Change where a name at home leads                    |
| [Home Assistant](home-assistant.md) | 34          | 20 ³             | 5       | Write an automation, a script or a scene             |
| [Uptime Kuma](uptime-kuma.md)       | 18          | 100 ³            | 1       | Add a monitor for a container, a DNS name or a value |
| [Google](google.md)                 | 55          | 269              | 4       | Get a file out of a mail                             |
| [Discord](discord.md)               | 18          | 250              | 1       | Search all messages of the server                    |
| [Graphite](graphite.md)             | 10          | 54 ²             | none    | –                                                    |
| [Sonos](sonos.md)                   | 50          | 207 ³            | none    | –                                                    |
| [Spotify](spotify.md)               | 28          | 55               | none    | –                                                    |
| [UniFi Protect](protect.md)         | 38          | 83 ³             | none    | –                                                    |
| [Text to speech](text-to-speech.md) | 1           | 39 ²             | none    | –                                                    |

¹ Agents have no tools for it. The number is the tools that T3 Code itself has.

² They aren't connectors: they start a program on the machine that calls them. The number is what that program can do.

³ Only what's documented, or for Beszel, Sonos and Uptime Kuma, what a script could count without an official list. The page says what's missing.

**The order is my judgement:** what stops a runner in the middle of building comes first. A long API doesn't mean that much is missing. Cloudflare's is the longest, and only 3 were worth it.

## The full list

Mike asked for it on December 25, 2026, at 4:08 PM ET: every tool that we could add, for every connector. It's in [all-tools.json](all-tools.json), one entry for each call of a service. **Seven services are still missing:** T3 Code, Graphite, Home Assistant, Beszel, Uptime Kuma, Sonos and text to speech.

| Service       | Have    | New       | Never  | Needs a right | Not clear | All       |
| ------------- | ------- | --------- | ------ | ------------- | --------- | --------- |
| GitHub        | 44      | 1,239     | 24     | 915           | 71        | 1,307     |
| Vercel        | 26      | 525       | 3      | 15            | 411       | 554       |
| Linear        | 33      | 471       | 13     | 16            | 0         | 517       |
| Cloudflare    | 52      | 4,093     | 14     | 2,355         | 497       | 4,159     |
| Google        | 48      | 157       | 0      | 28            | 0         | 205       |
| Discord       | 20      | 230       | 0      | 78            | 23        | 250       |
| Clerk         | 0       | 239       | 32     | 239           | 0         | 271       |
| UniFi         | 80      | 50        | 0      | 0             | 0         | 130       |
| UniFi Protect | 32      | 60        | 0      | 0             | 0         | 92        |
| Spotify       | 28      | 27        | 0      | 3             | 0         | 55        |
| **Together**  | **363** | **7,091** | **86** | **3,649**     | **1,002** | **7,540** |

- **Have:** a tool of ours does this today. `ours` says which one.
- **New:** no tool does it yet. That includes what the pages above call "Better not": Mike wants those too, turned off for every agent.
- **Never:** it doesn't exist on purpose. Only what signs somebody in as him, changes how he signs in, or changes what Agent Tools itself may do. `why` says which.
- **Needs a right:** part of "New". He hasn't given that right, or the service doesn't open the call to an app like ours. `needs` says what's missing.
- **Not clear:** part of "New" too. The service doesn't say which right it takes, so only a try shows it.

**Titles, columns and careful words come from one rule,** and nobody read all of them. What isn't clearly a read is under Writes. `byHand` marks what [a task text](next-tasks.md) makes by hand. `old` marks what the service itself calls outdated.

## When

- **27 of the 55 can come now.** They only look.
- **The other 28 come later:** the 24 that change something, and 4 that see private things, such as logs. Those wait until workers have sign-ins of their own, [step 5](../../roadmap.md#by-hand-in-this-order). Google's wait until after February 1, 2027.
- **Only one needs a new right from him:** testing how Cloudflare treats a request.
- **Eight need one real try first:** four for GitHub, two for Vercel, one for Discord and one for UniFi. The pages say why.

## What to know

- **For runners, the preset Builder turns on four connectors:** GitHub, Vercel, Linear and Cloudflare. A new tool anywhere else only helps a runner that he gives it to.
- **Clerk isn't in here.** It has no connector yet, and a page of its own.
- **Tasks, Messages, Specs and the like aren't either.** They're parts of Agent Tools, and not a service.

## How this was counted

By script, on December 25, 2026, from our code and from each service's own description where there is one. Every page says how at its end. No call went to a real account, and no key was used.
