# OpenDesign, as a design tool for Agent Tools

An idea from Mike, December 25, 2026. Nothing is decided and nothing gets built from this page. Checked that day in its code at `43b970b`, on its pages, and in reviews.

**In short:** worth a try on Boris, as it is. Not worth a fork.

## What it is

An open version of Claude Design. You write what you want, an agent on your machine makes it as HTML, and you see it live, comment on it and export it. It has no model of its own: it drives Claude Code, Codex and about 24 others that are installed next to it.

|                  |                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------- |
| Code             | [nexu-io/open-design](https://github.com/nexu-io/open-design), Apache 2.0, since April 2026 |
| Version          | 0.27.4. The beta of 1.0 came out on December 25, 2026                                       |
| Built with       | Next.js 16, an Express service, SQLite, Node 24                                             |
| Runs on          | Mac, Windows, Docker, Linux from source                                                     |
| Makes            | Prototypes, sites, slides, video. Exports HTML, PDF, PPTX, MP4                              |
| For other agents | An MCP server, a CLI and a REST API: create a project, start a run, read and write files    |
| Our design kit   | A folder with a `DESIGN.md` and a file with our colors, and it's in the picker              |

Our kit has the colors already, as `tokens.css` in `packages/design-kit/export`. The `DESIGN.md` would have to be written.

## Why not a fork inside our repo

- **It's far bigger than all of Agent Tools.** About 779,000 lines of TypeScript without its tests, against about 178,000 of ours with them.
- **It moves fast.** More than 800 open pull requests on the day we looked. A fork is behind after a day, and taking changes in becomes a job of its own.
- **It needs a machine.** It starts agents as programs and writes files. Our site runs on Vercel, where neither works.

## How it could fit

The same way as T3 Code: it runs on Boris, and we only have a thin line to it.

```mermaid
flowchart LR
  Mike -- "asks for a design" --> AT[Agent Tools]
  AT -- "thin connector" --> OD[OpenDesign on Boris]
  Kit[Our design kit as DESIGN.md] --> OD
  OD -- "starts" --> CC[Claude Code]
  CC -- "HTML files" --> OD
  OD -- "finished file" --> Art[Artifacts in the repo]
  Art --> Mike
```

Artifacts is what makes it useful to us: a finished design lands there as an HTML file, with everything inside.

## What to know before

- **Quality is disputed.** Reviews call it clearly behind Claude Design, and slow and hungry for usage. Mike's usage pays for it.
- **One password for everybody.** Its server version has one token and no users. So only behind Tailscale or Home Connection, never open.
- **Its Docker image has no agent in it.** On Linux, Claude Code gets mounted from the host. Ours must not be the one that Mike keeps there for himself, because no agent ever uses that: see [the decision](../decisions.md#december-25-2026).
- **It reports home.** Usage data is on until you say no. Its published builds always send crash and safety data. A build of our own sends none.
- **The project also sells a cloud version,** and pushes it in the app.
- **Many of its about 150 design systems imitate real brands.** We'd use only ours.

## The smallest try

1. In a container of its own on Boris, with our own build and a Claude Code sign-in of its own. Only Mike can give it that one.
2. Our design kit as its only design system.
3. One real job: the card "Queue", which we designed by hand on December 25. We compare three things: does it look like ours, how long did it take, and how much usage did it cost.

It's worth a connector when it does that better than Claude with our kit does today.
