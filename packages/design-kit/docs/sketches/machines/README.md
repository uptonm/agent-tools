# Machines sketch

[UPT-357](https://linear.app/uptonm/issue/UPT-357) · [Tasks B reference](https://github.com/uptonm/agent-tools/blob/6207e857/docs/sketches/tasks/b.png)

This is the [reviewed Machines sketch](https://github.com/uptonm/agent-tools/commit/73545164). Akira's review asked for capacity totals that reconcile, a shorter phone header, and a clearer drain decision. Mike approved the revision with color alignment in the build. [The fleet board](https://github.com/uptonm/agent-tools/pull/142) and [machine detail](https://github.com/uptonm/agent-tools/pull/145) shipped separately.

The fleet board shows where work can run and what needs attention. Each cluster is one machine. Filled slots are in use, solid outlines are free and dashed outlines are blocked. A stalled checkpoint goes in Needs you with the worker, resource pressure and the Undrain decision. Machine detail opens on its own page at every width with rerouting, resource history, checkpoints, the drain timeline, recorded skips and access controls.

Worker rows show the provider that runs each model. The provider name is printed alongside the model, including Grok Build · Opus. Provider marks come from the Tasks sketch’s copy of T3 Code’s assets, with the license in `providers/`.

| View                  | Desktop · 1440 px                          | Phone · 390 px                                 |
| --------------------- | ------------------------------------------ | ---------------------------------------------- |
| Fleet board           | [Capacity and attention](desktop.png)      | [Capacity and attention](phone.png)            |
| All machines cordoned |                                            | [Zero places ready](phone-cordoned.png)        |
| Machine detail        | [Timed-out drain](detail-desktop.png)      | [Timed-out drain, full page](detail-phone.png) |
| Empty fleet           | [Add the first machine](empty-desktop.png) | [Add the first machine](empty-phone.png)       |
| Making a command      | [Install pending](loading-desktop.png)     | [Install pending](loading-phone.png)           |

From the repository root, build the standalone sketch and open the resulting file in a browser.

```sh
bun packages/design-kit/docs/sketches/machines/build.ts > /tmp/upt-357-machines.html
```

All telemetry, tasks and state transitions use fictional data. Use `#build-mac-mini` for machine detail, `?view=cordoned` for the fleet warning, `?view=drained` for a completed drain, or `?view=empty`, `?view=making` and `?view=ready` for the install flow. The sample command uses a reserved address and a fake code. Turning wrapping off gives just the code block a horizontal scrollbar.

The live sketch was checked at 1440, 390 and 320 px. The fleet, detail, all-cordoned and install states fit without page-level horizontal scroll, overlapping rows or clipped text.
