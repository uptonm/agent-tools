# Tasks, sketched

Pictures of three ways to arrange the Tasks page, made of the design kit, with made-up data. No product code, and nothing here gets merged. B also works on a phone; A and C are desktop only.

| Picture | What it shows |
| --- | --- |
| `a.png` | A, the river: one column, top to bottom, by where work is in its life |
| `b.png` | B: the tree of all tasks, and next to it what needs you, who works and what's next |
| `c.png` | C: three cards side by side, by who has the ball |
| `b-task.png`, `b-menu.png` | B: a task open with its text, and another model for this one time |
| `b-automatic.png`, `b-settings.png`, `b-empty.png` | B: automatic, the queue settings under the card, nothing yet |
| `b-phone.png`, `b-phone-task.png`, `b-phone-now.png`, `b-phone-settings.png` | B at 390 wide |

To click through them: `bun source/serve.ts`, then open the address that it prints (port 4320, only this machine). It reloads when a file in `source` is saved.

## How B fits a smaller window

- **1200 and wider:** the list and Now side by side, the queue settings under the card.
- **769 to 1199:** a switch between Tasks and Now, the queue settings in a side panel.
- **768 and narrower:** the site's tabs at the bottom and one bar on top (Tasks or Now, which tasks, search, settings). A row is its title and its press, with type, status, number, labels and state in a line under them. Every menu and setting is a sheet.
- **Everywhere:** nothing scrolls sideways except a block of code that the owner set not to wrap, and nothing pulls past its end.

New parts, built from the kit's tokens: the chip for what a thing is, the progress ring, the one-line task row, the worker place, the box for what waits for you, the settings under the main card and the scrollbars.
