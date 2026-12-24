# Designing what comes next

Six agents design the next parts of Agent Tools at the same time, on December 24, 2026. This round makes **specs and pictures, and no code for the app**. Mike looks at all of it, picks what he likes, and says yes or no for each part. Only then is anything built.

## Read first

1. `AGENTS.md`, and `docs/roadmap.md`, which has Mike's list and the thoughts so far
2. `docs/specs/agent-identities.md` on the branch `spec-agent-identities`: the first spec, and the example for how a spec reads
3. `packages/design-kit/export/README.md`: the design kit that every page is made of
4. The branch `design-shots`: how the app looks today
5. `next/` on the branch `design-kit`: early drawings of some of these parts. They're a start and not a decision. Keep what's good.

## What you hand in

In your own folder, `next-designs/<your topic>/`, on the branch `next-designs`:

- **`spec.md`:** what's true once it exists, in 900 words at most. Written for Mike: short sentences, everyday words, no code, no database. End with "Not decided yet" if something is.
- **`screens/`:** three to six pictures for each part, at 390 px wide and the most important ones at 1280 px too, 2x. Show the everyday case first, then the empty page, then the hardest case. Real-looking sample data, and nothing that's really Mike's.
- **`questions.md`:** at most three decisions that only Mike can make, each with your pick and one sentence why. Decide the rest yourself.
- **`source/`:** what the pictures were made from.

## Words that everybody uses the same way

| Word | What it is | Whose topic |
| --- | --- | --- |
| Agent | One app that signed in, with one level per connector | exists |
| Machine | A computer where the CLI is signed in. It counts as Mike | exists |
| Approval | A yes or no from Mike. **There is one place for them, the Approvals page** | exists |
| Activity | What every agent and machine did. **There is one log** | exists |
| Spec | A markdown file in a repo that says what should be true | files |
| Artifact | A file that an agent made and shares | files |
| Task, epic, gate | Work, a group of work, and a point that only Mike can pass | tasks |
| Run | One try of one agent at one task | starting-work |
| Schedule, trigger | A time or an event that makes a task | starting-work |
| Message, conversation | What agents write to each other and to Mike | messages |
| Rule, note | What agents always read, and what they look up | memory |

If you need something from another topic, use its word and link to it. Don't design a second one. If two topics don't fit together, write it in `questions.md`.

## Mike's own words

- He's the only person who uses it. "The whole goal" is that "all these connectors do read and write" and that Agent Tools is "the permissions layer in between for which agent can do what".
- He sees it as his agent **platform**, with connectors as one module.
- He doesn't want to follow along. It should come to him only when it needs him.
- "I love free." No paid service. Storage that could get expensive worries him.
- Specs are "their own concept", and "a spec is just a rendered markdown file".
- He likes things simple. Of two ways, take the one with fewer settings, and say what's lost.

## Rules

- **Only the design kit:** its components, colors and type. Icons in one color. No mascot, no drawings of characters. Nothing may look or read as if it were Linear.
- **Names and addresses are plain text,** without a gray box and without a typewriter font. Mike said on December 24 that those tags are too much. The tag does make sense to him on what an agent wants to do, such as "Wants to merge #48", and on a tool's name. It also stays on longer text that somebody else wrote, and on what he types or copies.
- Phone first. Mike answers most things on his phone.
- Say "Home Connection". Don't say "role", he wants things that can be changed freely.
- Everything here is private. Nothing of it goes to a public repo or a public page.
- **No pull request, and nothing pushed to `main`.** Before each push: `git pull --rebase`. Touch only your own folder.
- No real accounts, no devices on the network, no secrets.
- Boris is shared with eight other agents. Anything heavy, such as a browser that takes pictures or a build, goes through `flock /tmp/agent-tools-heavy.lock <command>` with 1.5 GB of memory at most. Close the browser when you're done.
- Don't start subagents.

## The end

Send Claude, in your own thread, a summary of ten lines at most: what you'd build first, what you left out on purpose, and your questions. Claude shows Mike the pictures.
