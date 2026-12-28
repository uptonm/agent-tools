# Rules and skills

**Built for the workers of the queue.** Second readers don't run today ([Tasks](tasks.md)), and nothing starts a run on a schedule or an event yet. [How to set it up](../setup.md#github).

What every run gets when it starts. What agents look up later is [Memory](memory.md), a system of its own.

| | Rules | Skills |
| --- | --- | --- |
| **In short** | How you want things done, every time | How one kind of work is done |
| **For example** | "Write to me in everyday words" | How to write release notes |
| **A run gets** | All of them, in full | The name of each, and one line about when to use it |
| **Your file** | `rules.md` | `skills/release-notes/SKILL.md` |

Rules are your policies and procedures: things that are always relevant, so every run is given them. A memory is looked up when an agent needs it.

## Your files

- **They're in one private repo of yours,** which you pick on the page.
- **Only what you accepted reaches a run,** like with [Specs](specs-and-artifacts.md): the page shows what changed in the repo, with "Accept it" and "Put it back". GitHub can't make sure that only you change the files, because your agents use your sign-in there.
- **An agent suggests a change by making it in the repo.** It waits on the page until you accept it. When Agent Tools first finds a pending change to `rules.md`, it sends one approval notification to your enabled devices. A tap opens Rules and skills. Agent Tools checks the repo daily and when you open the page.
- **Your rules have at most 4,000 characters,** about one page. Every worker reads them every time. What's longer is a skill, or goes into a repo's `AGENTS.md`. The page says how many characters there are, and says so when they're full.
- **A skill is one text,** without scripts or other files.

## What a run gets

- **Every run that Agent Tools starts on T3 Code gets them:** workers and second readers, on Claude and on Codex. Later, also what a schedule or an event starts.
- **They're in the text that starts it.** Nothing is saved on the machine, and you paste nothing.
- **With each skill comes the command that reads the whole of it.**
- **When two things disagree, the first of these counts,** and the run is told so: what Agent Tools says about the run, such as "wait for green checks before merging", then the task, then the repo's own `AGENTS.md`, then your rules and skills.
- **The repo's `AGENTS.md` always wins over your rules.** Your rules are generic, such as snake case. A repo may say Pascal case. A repo that is the same all through matters more than your preference.
- **A change counts from the next start** after you accepted it. When GitHub doesn't answer, a run still gets what you accepted last.
- **A rule is a request, not a lock.** An agent can forget it. What must never happen belongs in the agent's settings.

## The page

"Rules and skills", on a phone under More. What changed is on top, then your rules, then your skills. You write on GitHub, or ask an agent to.

## Not for now

- The Claude app, ChatGPT and Muse. Nobody has tried yet whether they do what a pasted line says.
- Writing on the page itself.
- Rules for one repo. They belong in that repo's `AGENTS.md`.

## It's done when

1. You accept a rule that's easy to spot, such as "End every report with the word Tangerine". The next worker and the next reader do it, one on Claude and one on Codex.
2. You change that rule in the repo and don't accept it. The next run still follows the old one.
3. A task fits one of your skills and doesn't mention it. The worker reads that skill, which Activity shows, and does what it says.
4. A repo's `AGENTS.md` asks for Pascal case, and your rules ask for snake case. The next worker in that repo uses Pascal case.

## Not decided yet

- **What the repo is called.** You pick it on the page, so building doesn't wait for a name. Suggested: `instructions`, because it holds both.
- **Whether runs that you start right in T3 Code get the rules too.** We found no setting for it in T3 Code. Suggested: Agent Tools sends them when the agent there connects to it. That needs a try first.
