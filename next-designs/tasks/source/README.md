# What the pictures are made from

Drawings, not the running app: the design kit's own components in the app's frame, with sample data. Nothing here is built.

- `app.jsx`: every page. `?p=` picks the page, `?s=` its state.
- `app.css`: the little that the kit's components don't cover, with its tokens only. The frame, the logo tiles, the gate rows and the lineage line come from `next/source` on the `design-kit` branch.
- `shoot.ts`: serves the page with the kit from `packages/design-kit/export` and the logos from `apps/mcp/public`, and takes each picture at 390 and 1280 px wide, 2x.

## Take them again

From this folder:

```sh
flock /tmp/agent-tools-heavy.lock systemd-run --user --scope --quiet -p MemoryMax=1500M bun shoot.ts
```

- `bun shoot.ts tasks epic` takes only those two. `bun shoot.ts --serve` prints an address to open in a browser.
- It needs a headless Chrome. `CHROME` says where it is, and without it the one in `~/.t3/tools` is used.
- React 18 is fetched from unpkg once, into `.cache/`, which git ignores. The kit's export is made for React 18 on `window`.

## The pictures

| Picture | What it shows |
| --- | --- |
| `tasks` | The everyday page: twelve tasks are being worked on and nothing needs Mike. Also at 1280 |
| `tasks-needs-you` | Two gates wait. The first line says so and leads to Approvals |
| `tasks-empty` | No work yet, and which agents would see a new task |
| `tasks-stuck` | The hardest day: tasks that can't move on their own, an epic that grew, one stopped by Mike, a last try. Also at 1280 |
| `tasks-no-linear` | Linear can't be reached. Only who holds what is left |
| `tasks-new` | Giving work from the phone |
| `epic` | An epic that moves, with a gate that an agent added. Also at 1280 |
| `epic-proposed` | An epic that an agent proposed. Nothing starts before Mike's yes |
| `epic-grown` | Grown from 11 to 19 tasks and stopped, with a task that failed three times, one whose agent went quiet, and two that wait for each other |
| `task` | A task on its second try: who holds it, done when, needs, lineage, tries. Also at 1280 |
| `task-nobody` | Ready, and no agent may take it |
| `task-failed` | Failed three times: one wrong "done", one that went quiet, one that failed |
| `approvals` | Gates on the Approvals page, next to requests for tools. Gates show no time left |
| `gate` | A gate: what was done before it, what starts after it, the spec. Also at 1280 |
| `gate-not-yet` | "Not yet" asks what's missing and which task opens again |
| `gate-failed` | The request after three failed tries: try again, or drop the task |

All names, tasks and addresses are made up, except the names of the agents and of Boris, which the earlier drawings use too.
