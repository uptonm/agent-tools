# Machines sketch

[UPT-357](https://linear.app/uptonm/issue/UPT-357) · [Tasks B reference](https://github.com/uptonm/agent-tools/tree/tasks-redesign/docs/sketches/tasks)

The signed-in and revoked lists use the same machine names, system details, usage states and actions as the live page, with fictional data. The desktop sketch puts setup beside the raised list. On phones, setup sits between the lists. The ring shows how much time is left to use the one-time install command.

| Image                  | View                                        |
| ---------------------- | ------------------------------------------- |
| [Desktop](desktop.png) | 1440 × 900, after making an install command |
| [Phone](phone.png)     | 390 × 844, before making an install command |

From the repository root, build the standalone sketch and open the resulting file in a browser.

```sh
bun packages/design-kit/docs/sketches/machines/build.ts > /tmp/upt-357-machines.html
```

The install and revoke buttons change the sample state in the browser. Add `?view=empty`, `?view=making` or `?view=ready` to open a specific setup state. The sample command uses a reserved address and a fake code. It starts wrapped. Turning wrapping off gives just the code block a horizontal scrollbar.
