# What workers need, so that Mike is needed less

His goal, December 25, 2026: "The whole goal is to give the runners on Boris as many tools as possible to reduce most need for my involvement in building things."

So a tool is worth it when it takes away a reason to come to him. This page starts from those reasons, and not from tools. Checked that day on the machine where T3 Code runs. Nothing gets built from this page: what's on it becomes an issue first.

## Why work came to him, and what takes that away

| He was needed to                          | What takes that away                                                                                                                          | When                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Look at the live site after an update     | A test account of its own, with made-up data and nothing connected. Workers click through the real site themselves. His phone still needs him | He said yes, the way is open |
| Say again what he decided before          | Rules and skills in every worker's text. Memory is looked up when a worker needs it, never handed at the start                                | On the list                  |
| Say that something doesn't look like ours | The design kit as a skill, and a picture check before a pull request                                                                          | With rules and skills        |
| Fill in forms and start plans             | One press                                                                                                                                     | Being built                  |
| Find problems himself                     | Runs: security triage first, then broken builds                                                                                               | On the list                  |
| Sign in somewhere, make a key             | Mostly stays his                                                                                                                              |                              |
| Decide what gets built, and what it costs | Stays his                                                                                                                                     |                              |

## What a worker has today

- **Can do:** build, test, open pull requests, drive a browser without a screen, use a throwaway Postgres, search the web, and use all 14 connectors.
- **Can't do:** see the live site signed in, scan for security problems beyond `bun audit`, run Docker.
- **Room:** 8 cores and 11 GB of memory. Two workers fit. A tool that needs a server gets a container of its own on Boris.

## What to add, in this order

1. **A test account for the live site.**
2. **A skill for this repo:** start the local copy, take pictures, run single tests.
3. **Scanners.** They're free, need no account and no Docker, and run on the machine. Security triage uses them.
4. **Memory,** ours: see [Memory](memory.md).
5. **To try:** [OpenDesign](open-design.md) and [computer use](computer-use.md).

Not now: error tracking of its own, such as GlitchTip. Vercel's logs are there through our connector.

### The scanners

|                                                      | Looks for                        | License                                                | What to know                                                                                                                       |
| ---------------------------------------------------- | -------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| [OSV-Scanner](https://github.com/google/osv-scanner) | Packages with known problems     | Apache 2.0                                             | Reads our `bun.lock`. Sends the names and versions of packages and the hashes of files to osv.dev, and no code. Also works offline |
| [Semgrep](https://github.com/semgrep/semgrep)        | Risky code                       | LGPL 2.1. Its rules only for use inside, which ours is | Reports usage when it gets its rules from Semgrep's site, so it runs with `--metrics off`                                          |
| [Gitleaks](https://github.com/gitleaks/gitleaks)     | Keys in the code and its history | MIT                                                    | Only gets security fixes from now on. Its author goes on with [Betterleaks](https://github.com/betterleaks/betterleaks), MIT too   |

Between the last two, whoever builds it decides. Betterleaks can also try out the keys that it finds, at the service that they belong to. Ours must never do that.

## The catch

**A worker has nearly all of Mike's rights today.** Our CLI counts as him there. The only two exceptions: a changed spec waits for his press, and the tool that writes a file refuses `main`.

Each new tool adds to what one misled worker could do. So tools that only look can come now, and everything that writes or sees private things comes after workers have sign-ins of their own. No task of ours needs what's connected to his Claude and ChatGPT accounts. So workers run on entries of their own in T3 Code, without it: see [setup](../setup.md#entries-for-workers).
