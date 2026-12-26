# Tasks, sketched

Pictures of three ways to arrange the Tasks page, made of the design kit, with made-up data. No product code, and nothing here gets merged. B also works on a phone; A and C are desktop only.

| Picture | What it shows |
| --- | --- |
| `a.png` | A, the river: one column, top to bottom, by where work is in its life |
| `b.png` | B: the tree of all tasks, and next to it what needs you, who works and what's next |
| `c.png` | C: three cards side by side, by who has the ball |
| `b-task.png`, `b-menu.png` | B: a task's own page, and another model for this one time |
| `b-automatic.png`, `b-settings.png`, `b-settings-edit.png`, `b-empty.png` | B: automatic, the queue settings over Tasks, nothing yet |
| `b-phone.png`, `b-phone-nest.png`, `b-phone-task.png`, `b-phone-now.png`, `b-phone-settings.png`, `b-phone-settings-pool.png` | B at 390 wide: the list, a task's page, Now and the settings |

To click through them: `bun source/serve.ts`, then open the address that it prints (port 4320, only this machine). It reloads when a file in `source` is saved.

## A task's own page

A press on a task or an epic opens a page of its own, at `/b/task/UPT-344`. Nothing opens inside the list. On the left: its text and its one press. On the right: build, review, checks and merge, what it is, and what happened to it. Only the caret folds an epic.

## Project, epic, task

A project's header is raised, and on a phone it stays in sight while its tasks scroll by, as an epic's row does under it. A line drops from under each parent's caret and turns into each child with a round corner, ending at the last one. It's thin and gray under a project, and a slate blue under an epic. Under an epic on a phone, only what isn't a plain task shows its type. `b-phone-nest.png` shows where one project ends and the next begins.

## Queue settings

On a desktop they're a dialog over Tasks, so the list keeps its whole width. On a phone they're a page of their own at `/b/settings`, left with its back button or the browser's. They hold three things:

1. How many work at once, with a mark for each place, across the top.
2. Where the next task goes: the five tiers on the left, the providers on the right with the room each has left, and a flat line from each tier to who takes its next task. A provider that's ahead of even spending says "Waits", and takes a tier only when all of that tier's models wait.
3. The ranked pool of the tier that's picked in the picture. Drag the handle or use the arrow keys to reorder. A press on an entry changes it in place. A changed pool can go back to its default.

Usage itself is not here. It gets its own item in the sidebar, drawn separately: this sketch only adds the item and a link to it.

The rule that picks "Next" in the sketch is the first in your order that isn't ahead of even spending, or else the one with the most room. That's a proposal, not something the queue does today.

Tried and left out:

- A card for each provider with all its windows: that's the Usage page.
- One bar of how the next tasks would split: it can't say which tier goes where.
- All five pools open at once: nineteen lines that look alike.

## A model's logo

A model always stands after the logo of the provider that serves it, not of the lab that made it: Opus through Grok Build has Grok Build's logo. The logos are T3 Code's, in `source/harnesses` with its license.

## Widths

The sidebar is 200 (the kit's is 244) and Now is 300, which leaves the list 930 at 1440 and 760 at 1024, with the settings open or closed. The narrower sidebar is the sketch overriding the kit's `--sidebar-width`, so building it would need that change in the kit.

## How B fits a smaller window

- **1200 and wider:** the list and Now side by side.
- **769 to 1199:** a switch between Tasks and Now.
- **768 and narrower:** the site's tabs at the bottom and one bar on top (Tasks or Now, which tasks, search, settings). A row is its title, then one line with type, status, number, label, state and its press. A button is as big as its words, and takes a press 44 high (a few pixels less where a row meets an epic's). Menus are sheets.
- **Everywhere:** nothing scrolls sideways except a block of code that the owner set not to wrap, and nothing pulls past its end.

New parts, built from the kit's tokens: the chip for what a thing is, the progress ring, the one-line task row, the phone's two-line row, the lines of the tree, the task's page with its four steps and history, the worker place, the box for what waits for you, the stepper with its marks for places, the picture of tiers and providers, the ranked pool, the provider logos and the scrollbars. Usage's sidebar item has the kit's clock, because the kit draws nothing for its `usage` name.

All data is made up, usage and history included.
