# Tasks, sketched

Pictures of three ways to arrange the Tasks page, made of the design kit, with made-up data. No product code, and nothing here gets merged. B also works on a phone; A and C are desktop only.

| Picture | What it shows |
| --- | --- |
| `a.png` | A, the river: one column, top to bottom, by where work is in its life |
| `b.png` | B: the tree of all tasks, and next to it what needs you, who works and what's next |
| `c.png` | C: three cards side by side, by who has the ball |
| `b-task.png`, `b-menu.png` | B: a task's own page, and another model for this one time |
| `b-automatic.png`, `b-settings.png`, `b-empty.png` | B: automatic, the queue settings under the card, nothing yet |
| `b-phone.png`, `b-phone-task.png`, `b-phone-now.png`, `b-phone-settings.png` | B at 390 wide: the list, a task's page, Now and the settings |

To click through them: `bun source/serve.ts`, then open the address that it prints (port 4320, only this machine). It reloads when a file in `source` is saved.

## A task's own page

A press on a task or an epic opens a page of its own, at `/b/task/UPT-344`. Nothing opens inside the list. On the left: its text and its one press. On the right: build, review, checks and merge, what it is, and what happened to it. Only the caret folds an epic.

## Widths at 1440

| | Sidebar | Task list | Now, with what waits for you | Queue settings |
| --- | --- | --- | --- | --- |
| Settings closed | 200 | 930 | 300 | |
| Settings open | 200 | 638 | 300 | 300 |
| Round 2, open | 244 | 442 | 364 | 388 |

Now is as wide open as closed. The narrower sidebar is the sketch overriding the kit's `--sidebar-width`, so building it would need that change in the kit.

## How B fits a smaller window

- **1200 and wider:** the list and Now side by side, the queue settings under the card. A list that has given room to the settings shows a type as its icon, and only the labels that aren't the usual.
- **769 to 1199:** a switch between Tasks and Now, the queue settings in a side panel.
- **768 and narrower:** the site's tabs at the bottom and one bar on top (Tasks or Now, which tasks, search, settings). A row is its title, then one line with type, status, number, label, state and its press. A button is as big as its words, and takes a press 44 high. Every menu and setting is a sheet.
- **Everywhere:** nothing scrolls sideways except a block of code that the owner set not to wrap, and nothing pulls past its end.

New parts, built from the kit's tokens: the chip for what a thing is, the progress ring, the one-line task row, the phone's two-line row, the task's page with its four steps and history, the worker place, the box for what waits for you, the usage bars with the mark for even spending, the settings under the main card and the scrollbars.

All data is made up, usage and history included.
