# What the pictures were made from

A prototype made of the design kit's components and the app's frame, with sample data. It isn't the running app, and nothing in it is built.

- `app.jsx` and `app.css`: the pages. `?p=` picks the page and `?s=` its state.
- `terminals.js`: what the CLI prints, as text.
- `build.sh <folder>`: builds it from this repo's kit and logos. Run `bun install` in the repo first.
- `shots.mjs <address> <folder>`: takes the pictures, at 390 and 1280 px wide and 2x. It needs `playwright-core` and a Chromium at `$CHROME`. On Boris, run it through `flock /tmp/agent-tools-heavy.lock`.

## The pictures

1. **A machine with its identities.** `machines`, then one machine of each kind: `separate` (Boris), `guarded` (the laptop), `new` (nobody on it yet), `open` (as today) and `root` (an agent that can become root).
2. **Letting an agent in.** `add` is the whole page, `first-look` what a phone shows before scrolling. `shares-your-user` and `can-become-root` are the hard ones, `nothing-waiting` the empty one.
3. **Setting it up.** The one command, for Claude Code on the laptop, Codex on Boris and T3 Code in its container.
4. **What the terminal prints.** `you` on the laptop, an `agent` there, a machine that's `signed-out`, and `check` when something is wrong.
