# Machines sketch

[UPT-357](https://linear.app/uptonm/issue/UPT-357) · [Tasks B reference](https://github.com/uptonm/agent-tools/tree/tasks-redesign/docs/sketches/tasks)

The sample includes ten signed-in machines and two revoked machines. The sidebar matches Tasks B, including Usage. The signed-in list groups T3 worker machines above other machines. T3 worker machines show their state, worker places and any checkpoint progress beside the maintenance buttons. Cordon lets current work continue. Drain asks workers to save checkpoints and keeps the machine cordoned until Undrain. Open a machine to see its workers, drain history, skipped scheduled runs and access controls. Skipped runs stay skipped after Undrain. Revoke access has a separate destructive confirmation.

| View           | Desktop · 1440 × 900                  | Phone · 390 × 844                         |
| -------------- | ------------------------------------- | ----------------------------------------- |
| Machines       | [10 signed-in machines](desktop.png)  | [All worker machines cordoned](phone.png) |
| Machine detail | [Timed-out drain](detail-desktop.png) | [Timed-out drain](detail-phone.png)       |

From the repository root, build the standalone sketch and open the resulting file in a browser.

```sh
bun packages/design-kit/docs/sketches/machines/build.ts > /tmp/upt-357-machines.html
```

The controls change fictional state in the browser. Use `?view=cordoned` for the warning or `?view=drained` for a completed drain. Use `?view=empty`, `?view=making` or `?view=ready` to open specific install states. The sample command uses a reserved address and a fake code. Turning wrapping off gives just the code block a horizontal scrollbar.
