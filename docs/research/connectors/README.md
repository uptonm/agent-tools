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

Mike asked for it on December 25, 2026, at 4:08 PM ET: every tool that we could add, for every connector. It's in [all-tools.json](all-tools.json), one entry for each call of a service, or for each command where there are no calls.

| Service        | Have    | New       | Never   | Needs a right | Not clear | All       |
| -------------- | ------- | --------- | ------- | ------------- | --------- | --------- |
| GitHub         | 44      | 1,231     | 32      | 908           | 70        | 1,307     |
| Vercel         | 26      | 522       | 6       | 15            | 408       | 554       |
| Linear         | 33      | 471       | 13      | 16            | 0         | 517       |
| Cloudflare     | 52      | 4,086     | 21      | 2,350         | 495       | 4,159     |
| Google         | 48      | 157       | 0       | 28            | 0         | 205       |
| Discord        | 19      | 228       | 3       | 78            | 23        | 250       |
| Clerk          | 0       | 259       | 12      | 259           | 0         | 271       |
| T3 Code        | 0       | 101       | 3       | 36            | 0         | 104       |
| Graphite       | 10      | 46        | 1       | 0             | 0         | 57        |
| Home Assistant | 15      | 610       | 23      | 0             | 0         | 648       |
| Beszel         | 16      | 47        | 1       | 0             | 0         | 64        |
| Uptime Kuma    | 22      | 71        | 10      | 0             | 0         | 103       |
| UniFi          | 80      | 210       | 0       | 0             | 0         | 290       |
| UniFi Protect  | 32      | 74        | 1       | 0             | 0         | 107       |
| Sonos          | 46      | 161       | 0       | 0             | 0         | 207       |
| Spotify        | 28      | 27        | 0       | 3             | 0         | 55        |
| Text to speech | 1       | 3         | 0       | 0             | 0         | 4         |
| **Together**   | **472** | **8,304** | **126** | **3,693**     | **996**   | **8,902** |

- **Have:** a tool of ours does this today. `ours` says which one. These are calls and not tools: one of our tools can use several.
- **New:** no tool does it yet. That includes what the pages above call "Better not": Mike wants those too, turned off for every agent.
- **Never:** it doesn't exist on purpose. That's three things: signing in as somebody or changing how somebody signs in, a key to his whole account at a service, and what Agent Tools itself signs in with. `why` says which. A call that only looks at such things is in, unless its title or path names a key. A call that hands out a smaller key is in, and the key is taken out of its answer. For Clerk it's the 12 calls that exist in neither half in the draft on `clerk-wider` (`aa41cdd6`), which isn't agreed yet. 22 more are marked as only for test users, and no change works on his own user.
- **Needs a right:** part of "New". He hasn't given that right, or the service doesn't open the call to an app like ours. `needs` says what's missing.
- **Not clear:** part of "New" too. The service doesn't say which right it takes, so only a try shows it.

`why`, `area` and the titles speak to him, because he reads them on a page.

**Columns, careful words and what stays out follow [the notes for API tools](https://github.com/uptonm/agent-tools/blob/all-api-tools/docs/all-api-tools.md),** on the branch `all-api-tools`. A script applied them. The titles are the services' own words, cleaned up by a script. Nobody read all of it. What isn't clearly a read is under Writes. What we have keeps the words that a person chose. "Not checked by hand" means that the rule found no careful words for a change. It doesn't mean that the change is harmless.

**Not in this round:** 1,069 of the new ones, and `later` says why. They're T3 Code, Graphite, text to speech, Clerk, Home Assistant's calls that aren't documented, and Uptime Kuma's commands.

`byHand` marks what [a task text](next-tasks.md) makes by hand. `old` marks what the service itself calls outdated. For the seven services without a description, a script took the calls from their source or their docs. Most of those titles are written by hand.

**What the list leaves out:**

- **Home Assistant's 1,160 actions,** such as "turn on a light". One tool of ours can call each of them, so they'd be the same tool again and again. Also 34 addresses that its code only builds while it runs.
- **Text to speech:** the 39 options of its program are settings of one tool and not tools.
- **UniFi and UniFi Protect:** 26 calls that others found in their apps, because a tool of ours does the same already. The others are in, marked as not documented.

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
