# Computer use that we host ourselves

An idea from Mike, December 25, 2026. Nothing is decided and nothing gets built from this page. Checked that day in the code of Freefall (`a85dec9`) and Cua (`f93861c`), on their pages, and in articles.

**In short:** Skydive is for talking to your own Mac. For our workers, a computer of their own on Boris fits better, and Cua is the one to try. Most open copies of Skydive are only days old, and nothing for a machine with your sign-ins yet.

## OpenAI's Skydive

It came out on December 14, 2026. You talk, and ChatGPT clicks and types on your Mac while you watch. It watches live video of the screen instead of single pictures, and OpenAI says that makes it more than 10 times faster than before.

- In ChatGPT's Mac app, from $100 a month, for about 5 hours a week. Windows is announced.
- No API that we found, so Agent Tools can't use it.
- It isn't open.

## The open ones

|                  | Freefall                                                                             | Cua                                                                                                                                                                                |
| ---------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Code             | [walidboulanouar/freefall](https://github.com/walidboulanouar/freefall), MIT         | [trycua/cua](https://github.com/trycua/cua), MIT. The service inside its Linux desktops is FSL, free for our own use                                                               |
| What for         | Talk to your own computer, like Skydive                                              | Give agents a computer to work on                                                                                                                                                  |
| Where            | Your Mac, with Apple silicon. Windows and Linux are previews                         | Your Mac, or a throwaway Linux desktop in Docker                                                                                                                                   |
| Model            | Any, also your ChatGPT plan                                                          | Whatever agent connects to it                                                                                                                                                      |
| For other agents | MCP server                                                                           | MCP server and CLI                                                                                                                                                                 |
| Age              | Days: since December 15, 2026                                                        | Since January 2025                                                                                                                                                                 |
| Watch out for    | The Mac app isn't signed by Apple. It sees your whole screen. Fake copies are around | Reports usage unless it's turned off. The company also sells a cloud. Its app Cua Spaces gets no new features any more, so a try has to start from its driver and its Linux images |

Others with a name: Agent S (Apache 2.0, older, has a sandbox), Opensky, DeskDive, AutoCua. There are dozens of new ones called "OpenSkydive", by different people.

## How it could fit

```mermaid
flowchart LR
  W[Worker in T3 Code] -- "thin connector" --> AT[Agent Tools]
  AT -- "Off, Ask or Allow" --> Desk[Linux desktop on Boris, one for each job]
  Desk --> Site[A site or an app without an API]
  Desk -- "picture of what it did" --> AT
  Desk -. "never" .-> Mac[Mike's Mac and sign-ins]
```

- **What we'd get:** workers could use what has no API, and check our own site like a person does.
- **Why not on the Mac:** there, an agent has every sign-in you have, and a page it reads can tell it what to do. In its own empty desktop, the most it can break is that desktop.
- **For your own Mac,** Claude and ChatGPT both have computer use already. That needs nothing from us.

## What to know before

- It's slow and costs usage compared with a connector. So it's for what a connector can't do.
- A desktop with a sign-in in it is as much worth protecting as a key. The first one gets none.
- It belongs after the security check of the machine where T3 Code runs.

## The smallest try

1. One Cua Linux desktop in Docker on Boris, usage reports off, no sign-ins, cut off from the home network.
2. One worker gets it over MCP.
3. One real job: open our own site's sample pages, click through the card "Queue", and say what looks wrong.

It's worth a connector when it finds things that our tests and pictures don't.
