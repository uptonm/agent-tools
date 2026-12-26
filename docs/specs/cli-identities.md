# Who is using the CLI

An agent that runs the CLI on one of your machines can have a sign-in of its own, so a call says whose it is. This builds on [Agent identities and permissions](agent-identities.md), and adds no settings, presets or approvals.

**What was signed in before stays as it is until you change it.** Such a machine still counts as you, and so does whatever runs the CLI there without an agent's sign-in. That ends when you [guard the machine](../setup.md#a-machine-where-nothing-counts-as-you).

## What's true

- **A machine no longer counts as anyone.** It's a place that holds sign-ins: yours, one for each agent there, and Home Connection's.
- **The sign-in decides who a call is from.** A name alone decides nothing.
- **An agent on a machine is an agent like any other,** such as "Claude Code on the laptop": the Agents page, a preset, Approvals and Activity.
- **The agent’s pause follows its sign-in.** [Pause agent](agent-identities.md#pause-an-agent) stops that agent’s CLI tool calls. Your own CLI sign-in and the machine’s workers continue.
- **A call that proves nothing is an agent too.** Where agents share your user, it's "Unnamed on the laptop", with settings of its own. An agent that leaves its name out should lose rights, not gain them.
- **No agent may be called unnamed,** in any case and with spaces around it. That name is the built-in agent for a call that gives no name.
- **The page never says more than a machine can keep.** Each machine shows one of three words.

## Three kinds of machine

| Kind | What it means | A call without a name is |
| --- | --- | --- |
| **Open** | A sign-in there counts as you, or an agent there can read one of yours. So whatever can read it counts as you too. Names are for Activity, and nothing holds. Machines from before are this | You |
| **Guarded** | No sign-in there counts as you, and no agent there can read one of yours. Yours there counts as Unnamed | Unnamed, an agent |
| **Separate** | A sign-in there counts as you, each agent has a user or a container of its own and can't become root, and you said so | You: nobody else is under your user |

What you set decides the kind. What an agent's CLI finds when it asks to get in is shown, with the time. It can keep a machine from being Separate or Guarded, and never makes it either.

- **An agent that can become root doesn't make a Guarded machine Open.** Nothing there counts as you, so it still can't act as you. The page says that it can use every sign-in on the machine.
- **An agent that could read a sign-in of yours makes its machine Open,** also when that sign-in names another machine. While that sign-in works, the agent could act as you. Revoke it, and the machine is Guarded again.
- **Separate is your word,** about the agents that were there when you said it. It ends when another agent gets in there, and you look again.
- **A new machine starts Guarded,** unless you pick "Count it as me" when you connect it. The ones you have stay Open until you change them.
- **While only you are on a machine, Open is no warning.** The word turns yellow with the first agent there.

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

Only the last three are walls. The first three only help against mistakes, so the page doesn't count them. The local service, Touch ID and the press on your phone aren't built.

## Your laptop

You and your agents work there under the same user, and nothing on the laptop can fully tell you apart. So it's Guarded:

- Agents say their names and keep to their own settings.
- You type as always, and what you type counts as Unnamed. What Unnamed may do runs at once, a tool on Ask waits in Approvals, and a tool that's off is refused. Nothing that you type there says "this is me".
- For more, you change what Unnamed may do, on the site. To count as yourself there again, you run `agent-tools login` and pick "Count it as me". That's a new sign-in, and the laptop is Open again.

What stays open, and the page says so:

- Agents under your user can use each other's sign-ins, and Unnamed's. The page names each agent that can use more than its own. It doesn't work out the most that any of them may do.
- An approval answered in a browser on the same laptop is only as separate as that browser. Only your phone is really apart.

## Boris

On Boris itself, only you are signed in. What you run there through your tunnel is you, Claude Code included: your user and your sign-in. It isn't an agent, and it never gets a sign-in of its own. That you can use `sudo` there changes nothing, because nobody looks at your own user. Until an agent runs there, Boris shows Open, which only says that your sign-in there counts as you.

T3 Code runs on a virtual machine of its own on Boris, with its own sign-in. It can't read what's on the host, so for Agent Tools it's another machine.

Claude on Boris, a worker of its own, comes later, with a user of its own and without `sudo`. Then Boris can be Separate: none can read another's sign-in, and you type there as always.

## Setting it up

One command for each agent on a machine, run where the agent runs:

- **Claude Code:** `agent-tools agent add claude-code`
- **Codex:** `agent-tools agent add codex`
- **T3 Code, on its virtual machine on Boris:** `agent-tools agent add t3-code`, inside it

Each prints a link. The page shows the agent waiting, with its machine and where it runs. You pick a preset and press Allow.

**A call has to say which agent it is.** Each agent's sign-in has a file of its own, next to the machine's.

- For Claude Code, the command adds one line to its settings, so that every command it runs names it. For Codex, it prints the lines to add.
- Anywhere else, such as T3 Code on its own machine, you set `AGENT_TOOLS_AGENT` to the agent's name once where it runs. Then everything there is that agent.
- A call that names nobody uses the machine's own sign-in. Where there's none, it ends and says how to name itself. It's never taken for the only agent there.
- A call that names an agent only ever uses that agent's sign-in. If that's missing or broken, the call ends. It never uses the machine's own instead.

A machine becomes Guarded with one button on its page, after a page that says what changes. No button takes that back: a sign-in only ever loses rights.

## Home Connection

Its sign-in on Boris is neither you nor an agent. It's a kind of its own: it keeps the tunnel open and runs the local tools that the site sends. It can't call a tool itself and has no settings. Its machine's page lists it.

Before, it was an ordinary machine sign-in, which could do everything as you.

## What it needs first

- Nothing but [Agent identities and permissions](agent-identities.md), which is built.
- The queue only runs without you watching once T3 Code's machine is Guarded. Until then, whatever [Starting work](starting-work.md) starts there counts as you, and [Messages](messages.md) can't hold it back.

## Not decided yet

- **Touch ID, or a press on your phone, for one command as you on a Guarded machine.** Neither is built. Touch ID should work on a Mac without a paid Apple account, but nobody has tried it. Until one of them exists, what's too much for Unnamed is changed on the site.
- **Whether the CLI looks at which program started it,** to name an agent that forgot to.
- **Windows,** and a laptop you reach from elsewhere: no finger there, so your phone.
