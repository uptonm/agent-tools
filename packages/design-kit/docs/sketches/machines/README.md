# Machines sketch

[UPT-357](https://linear.app/uptonm/issue/UPT-357) · [Tasks B reference](https://github.com/uptonm/agent-tools/tree/tasks-redesign/docs/sketches/tasks)

The fleet board counts free places against accepting capacity. Each cluster is one machine. Filled slots are in use, solid outlines are free and dashed outlines are blocked. A stalled checkpoint goes in Needs you with the worker, resource pressure and the Undrain decision. Each machine opens a detail page with rerouting, 30-minute resource history with an 85% pressure line, worker checkpoints, the drain timeline, recorded skips and a separate Revoke confirmation.

Worker rows show the provider that runs each model. The provider name is printed alongside the model, including Grok Build · Opus. Provider marks come from the Tasks sketch’s copy of T3 Code’s assets, with the license in `providers/`.

| View                  | Desktop · 1440 px                     | Phone · 390 px                                 |
| --------------------- | ------------------------------------- | ---------------------------------------------- |
| Fleet board           | [Capacity and attention](desktop.png) | [Capacity and attention](phone.png)            |
| All machines cordoned |                                       | [Zero places ready](phone-cordoned.png)        |
| Machine detail        | [Timed-out drain](detail-desktop.png) | [Timed-out drain, full page](detail-phone.png) |

From the repository root, build the standalone sketch and open the resulting file in a browser.

```sh
bun packages/design-kit/docs/sketches/machines/build.ts > /tmp/upt-357-machines.html
```

All telemetry, tasks and state transitions use fictional data. Use `?view=cordoned` for the fleet warning, `?view=drained` for a completed drain, or `?view=empty`, `?view=making` and `?view=ready` for the install flow. The sample command uses a reserved address and a fake code. Turning wrapping off gives just the code block a horizontal scrollbar.
