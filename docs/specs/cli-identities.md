# Who is using the CLI

Today, whatever runs the CLI on a signed-in machine counts as you. This says how the CLI tells you from your agents later. It builds on [Agent identities and permissions](agent-identities.md), and adds no settings, presets or approvals.

**Until this is live, every CLI counts as you, and nothing changes.**

## What's true once it exists

- **A machine no longer counts as anyone.** It's a place that holds sign-ins: yours, one for each agent there, and Home Connection's.
- **The sign-in decides who a call is from.** A name alone decides nothing.
- **An agent on a machine is an agent like any other,** such as "Claude Code on the laptop": the Agents page, a preset, Approvals and Activity.
- **A call that proves nothing is an agent too.** Where agents share your user, it's "Unnamed on the laptop", with settings of its own. An agent that leaves its name out should lose rights, not gain them.
- **The page never says more than a machine can keep.** Each machine shows one of three words.

## Three kinds of machine

| Kind | What it means | A call without a name is |
| --- | --- | --- |
| **Open** | Agents can read your sign-in. Names are for Activity, and nothing holds. This is today | You |
| **Guarded** | Agents share your user, but your sign-in isn't in a file | Unnamed, an agent |
| **Separate** | Each agent has a user or a container of its own, and can't become root | You: nobody else is under your user |

The CLI checks the kind, and the page shows when. An agent that can become root makes its machine Open, whatever was set up. A new machine starts Guarded. The ones you have stay Open until you change them.

## What each way really stops

| Way | Stops | Doesn't stop | Costs you each day |
| --- | --- | --- | --- |
| **The agent says its name** | Mistakes, and an agent that was talked into something | An agent that leaves its name out, or takes another sign-in | Nothing |
| **A local service that sees which program asks** | The same, a little better | Programs under one user can steer each other | Nothing, but one more thing to break |
| **The agent app's own sandbox** | Reading your sign-in from inside it | Whatever runs outside it. It's the app's setting, not ours | Nothing |
| **Touch ID,** Mac only | Anything done as you without your finger | A prompt that lies about what it runs. A touch out of habit | One touch for a command that agents may not run |
| **A press on your phone** | Everything on the machine. The phone shows what the site received | A yes without reading | One tap |
| **A user of its own** | Reading your sign-in, and other agents' | Root. A file it wrote that you then run | Nothing on a server. A lot on a laptop: it can't work in your folders |
| **A container** | The same, and your files unless you share them in | A shared folder with your sign-in in it. Access to Docker | Nothing, where it's there already |

Only the last three are walls. The first three only help against mistakes, so the page doesn't count them.

## Your laptop

You and your agents work there under the same user, and nothing on the laptop can fully tell you apart. So it's Guarded:

- Agents say their names and keep to their own settings.
- You type as always. What Unnamed may do runs at once. For more, the CLI asks for your finger, for that one command.
- A touch isn't an approval. It's you running your own command, and Activity says "you, by Touch ID".

What stays open, and the page says so:

- Agents under your user can use each other's sign-ins. So the page shows the most that any of them may do.
- A program on the laptop can put up a Touch ID prompt of its own. Don't touch for one you didn't start.
- An approval answered in a browser on the same laptop is only as separate as that browser. Only your phone is really apart.

## Boris

Boris is Separate. You have your user, Claude has its own without `sudo`, and T3 Code has its container. None can read another's sign-in, and you type there as always.

## Setting it up

One command for each agent on a machine, run where the agent runs:

- **Claude Code:** `agent-tools agent add claude-code`
- **Codex:** `agent-tools agent add codex`
- **T3 Code's container on Boris:** `agent-tools agent add t3-code`, inside it

Each prints a link. The page shows the agent waiting, with its machine and where it runs. You pick a preset and press Allow.

For an agent that shares your user, the command also adds one line to that app's settings, so that it says its name. Under its own user or in a container, everything is that agent.

A machine becomes Guarded with one button on its page. Once on each Mac, `agent-tools me` adds your Touch ID.

## Home Connection

Its sign-in on Boris is neither you nor an agent. It becomes a kind of its own: it keeps the tunnel open and runs the local tools that the site sends. It can't call a tool itself and has no settings. Its machine's page lists it.

Today it's an ordinary machine sign-in, which could do everything as you. That ends first, by itself: it's small, and it changes nothing that you see.

## What it needs first

- Nothing but [Agent identities and permissions](agent-identities.md), which is built.
- Others wait for it: work that starts by itself on a machine, in [Starting work](starting-work.md), and what [Messages](messages.md) can't hold back there.

## Not decided yet

- **Whether some of your own commands go to your phone,** such as deleting, instead of asking for a touch. That was meant for tools that always ask, and there are none any more.
- **Touch ID from our CLI.** It should work on a Mac without a paid Apple account, but nobody has tried it. Until then, your phone does that job.
- **Whether the CLI looks at which program started it,** to name an agent that forgot to.
- **Windows,** and a laptop you reach from elsewhere: no finger there, so your phone.
