# Working on agent-tools

`bun run check` runs types, lint and tests, and must pass. The README covers the layout and how to run everything.

## Add a connector

`packages/linear` is the one to copy. Say you're adding `acme`:

1. **Name it.** Add `"acme"` to `Service` in `packages/internal/key-store/key-store.ts`.
2. **Declare what it needs** in `packages/acme/connect.ts`: one entry in `fields` for each value the user has to give.
   - `kind: "secret"` is never shown again once saved. `kind: "setting"` is. `kind: "switch"` is a checkbox, and `"yes"` when it's on.
   - `required: true` makes it a `string` in the code, and tools fail with `missing_key` without it.
   - The Connectors page builds its form from this, and saves every value encrypted. There's nothing to add there or in the database.
   - Ask for a key only when the service has no page where a user can approve access. Otherwise, connect it with a button: see below.
3. **Write `client.ts`**, the only file that talks to the service. Check every response with Zod. Say whether a request is a `read` or a `write`: `requestJson` retries reads, and never writes. Turn the service's refusals into `ToolError`s with a fitting code.
4. **Write `operations/`**, one file for each thing it can do. They take the client and plain values.
5. **Write `tools/`**, one file for each tool: name, description, input, and a call to the operation. Share inputs through `tools/inputs.ts`.
6. **Export a `Connector`** from `index.ts`, with its `tools` and a `status` that makes one cheap call and says who the key belongs to. `agent-tools status` and the Connectors page show it. `runsOn` is `"hosted"`, or `"home-box"` for something on the home network: see below.
7. **List it** in `packages/catalog/index.ts`. The CLI and MCP pick the tools up from there.
8. **Test it** against a fake of the service, as `tests/linear.test.ts` does. Copy the fake's refusals from what the real service sends. Add the fake to `FAKES` in `tests/local-stack.ts` and one call for each tool to `tests/connector-cases.ts`: those run through the compiled CLI and MCP.
9. **Record it.** If it replaces commands from `home`, add them to `scripts/parity-map.ts` and run `bun run parity <path to home>`. Give a reason for each one that won't get a tool.
10. **Say how to set it up** in `docs/setup.md`: the exact clicks, and which values `home` already has. Add it to the list at the top too.

## Connect a service with a button

`packages/github/connection.ts` is the one to copy. Three kinds of values are involved, and each has one place:

| What                                                       | Who sets it                            | Declared in                    | Saved in           |
| ---------------------------------------------------------- | -------------------------------------- | ------------------------------ | ------------------ |
| The server's app: what identifies agent-tools to a service | The owner, once, on Server setup       | `connection.app.fields`        | `server_apps`      |
| A connection: what one user approved                       | The Connect button. Nobody types it    | what `connection.find` returns | `connections`      |
| Settings, such as a default repo                           | Each user, if they like, on Connectors | `fields`, all optional         | `connector_fields` |

1. **Export a `connection`** and put it on the `Connector`. Its type, in `packages/internal/connection.ts`, says what each part is for. The hosted app does the rest for every service alike: both pages, the state, the callback at `/connectors/<service>/callback`, encryption, and Disconnect. Nothing under `apps/mcp` should name your service.
2. **Name what the tools need** in `app.forTools`. Only those fields of the server's app reach your tools, through `readFields`, next to the connection and the settings. Leave out a client secret that only signing in uses.
3. **Prove where the app is installed.** `find` has to ask the service, with the app's own credential or with the one-time code. An ID from the address can be made up. If anyone could have installed the app, refuse.
4. **Check the app** in `app.check`, with a call that fails for a wrong ID or key. Nothing is saved until it passes.
5. **Test the whole way,** as `tests/github-setup.test.ts` does: Server setup, Connect, a forged way back, a tool, Disconnect.

A connector that asks for keys today has values saved. Move them as `apps/mcp/db/move-github-app.ts` does, in the deploy, so nobody has to enter them again. Keep the old rows until the new ones are proven live.

## Add a connector that runs on the home box

For a device at home, which the hosted app can't reach. The hosted app sends the call and the saved values through a Cloudflare Tunnel to `agent-tools serve`, which runs the same tool there. `packages/assistant` is the one to copy. Follow the steps above, except:

1. **Export a `HomeBoxConnector`**, with `runsOn: "home-box"`, and list it in `packages/catalog/home-box.ts` instead of `index.ts`. `serve` is built from that list alone.
2. **Ask for an `address`**, as a setting. If the device can have a self-signed certificate, add `acceptSelfSigned: selfSignedField`.
3. **Send requests with `askDevice`** in `client.ts`, and pass it both fields. It never follows a redirect, and only it and `deviceSocket` may skip a certificate check. It returns the device's answer as it is: check the status and the body yourself. For a device that needs a socket, `deviceSocket` gives the address and the certificate rule to connect with.
4. **Test it** by adding a fake device to `tests/home-lab-cases.ts`, instead of `connector-cases.ts` and `FAKES`. Its calls go through the compiled CLI, MCP and the real `serve`.

Nothing in a tool should depend on the box remembering something from an earlier call: `serve` keeps nothing, and may restart. Never print anything in a tool, because `serve`'s output goes to the box's log. A call may take 40 seconds in all.

## Add a tool that runs on the calling machine

Some tools work on the machine that calls them, such as `packages/graphite` on the repository in the current folder. They run inside the CLI, signed in or not. The hosted app and MCP don't have them.

They aren't connectors, because they have no key: export a list of tools, and add it to `packages/catalog/machine.ts`. Start other programs with `runProgram`, from `@agent-tools/internal/program`. It uses no shell, stops a program that takes too long, and says how to install a missing one. Text that isn't yours goes to stdin or as `--flag=value`, so it can't become a flag. The rules below hold here too. `tests/machine-tools.test.ts` tests them with fake programs.

## Rules for tools

- **Name:** `service_verb_thing`, such as `linear_list_issues`. The CLI turns it into `linear list-issues`.
- **Effect:** `read` only looks. `write` only adds. `destructive` replaces or removes something, even if it can be undone. Changing what a device does, even a light, is `destructive`, and so is anything that can reach such a change. MCP clients see this as annotations and may ask the user first.
- **Confirmation:** `defineTool` adds a `confirm` input to everything that isn't a `read`, and refuses to run without it. You only write `action`, which says what is about to happen.
- **Names from the user:** match exactly, and refuse when several things match. Never pick the first one. `pickOne` in `packages/linear/operations/find` shows how.
- **Text from strangers**, such as mail, is marked as data and not instructions, as `packages/google/untrusted.ts` does.
- **Inputs** are flat strings, numbers and booleans, so each one can be a CLI flag.
- **Files:** a tool that returns one sets `returnsFile: true` and returns `{ file: toolFile(name, mimeType, bytes) }`, next to any other fields. MCP clients get an image or an embedded file. The CLI saves it, or takes `--out <path>` or `--stdout`. An input made with `fileInput()` takes base64, and its CLI flag takes a path. Files can be up to 3 MB, because Vercel caps a call at 4.5 MB.
- **Private text**, such as a message to someone, goes in `privateInputs`. The activity log then keeps only its length.
- **Errors** are shown as they are and kept in the activity log, so never put a key in one.
- **Keys** come only from `readFields`. Reading the environment fails lint.

## Change the database

Edit `apps/mcp/db/schema.ts`, then run `bun run --cwd apps/mcp db:generate`. The old version keeps serving while a migration runs, and a rollback brings it back, so add first and remove in a later pull request.
