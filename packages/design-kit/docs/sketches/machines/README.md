# Machines sketch

[UPT-357](https://linear.app/uptonm/issue/UPT-357) · [Tasks B reference](https://github.com/uptonm/agent-tools/tree/tasks-redesign/docs/sketches/tasks)

Each T3 worker machine shows its worker places in use. Manage opens its maintenance controls. Cordon stops new work and lets current work continue. Drain also asks running workers to save checkpoints. The rings show checkpoints saved, including where a worker timed out. Machines stay cordoned after a drain until you choose Undrain. When every worker machine is cordoned, the warning explains why scheduled runs are recorded as skipped and won’t catch up. Revoke access has its own destructive confirmation.

| Image                  | View                                                                   |
| ---------------------- | ---------------------------------------------------------------------- |
| [Desktop](desktop.png) | 1440 × 900, one machine accepting work, one draining and one timed out |
| [Phone](phone.png)     | 390 × 844, all worker machines cordoned                                |

From the repository root, build the standalone sketch and open the resulting file in a browser.

```sh
bun packages/design-kit/docs/sketches/machines/build.ts > /tmp/upt-357-machines.html
```

The controls change fictional state in the browser. Use `?view=cordoned` for the warning or `?view=drained` to see a completed drain. The existing `?view=empty`, `?view=making` and `?view=ready` show the install flow. The sample command uses a reserved address and a fake code. It starts wrapped. Turning wrapping off gives just the code block a horizontal scrollbar.
