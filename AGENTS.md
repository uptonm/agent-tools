# Working on agent-tools

`bun run check:quick` before a pull request: types, lint, and the tests that your change can reach. GitHub runs all of them, and they must pass. [CONTRIBUTING.md](CONTRIBUTING.md#test-it-without-waiting-twice) says when to run all of them first. The README covers the layout and how to run everything.

Every pull request shows what it changes and that it works. `bun run pull-request` makes its text, and [CONTRIBUTING.md](CONTRIBUTING.md) says what's in it.

**Never push to `main`.** Open a pull request. The lead merges it on GitHub. A worker that the queue started never merges one.

## What it's for

Mike's agents read and change things in every service that Mike uses. Agent Tools is the layer in between: it decides for each agent what that one may do. Every tool is on Off, Ask or Allow for it, by the tool's column, Reads or Writes, or by itself.

So a connector that can only read isn't finished. Ask the service for every permission that a useful tool needs, to change things as well as to read them, and leave the limits to Agent Tools. Cover what somebody really does with the service, not its whole API.

A machine that's signed in has no such limits: see "Machines" in `docs/setup.md`.

## Track the work

**No work starts without an issue.** Whoever starts, finishes, finds or postpones something tells the thread that keeps Linear right then: [CONTRIBUTING.md](CONTRIBUTING.md#everything-is-tracked-in-linear) says how. **A worker of the queue** only reports with the commands in its own text.

The work is in Linear: workspace `uptonm`, team Uptonm, in the projects whose names start with **Agent Tools:**. Atlas and Hermes Swarm there aren't ours, so change nothing in them.

- **One issue for each thing Mike gets,** not for each pull request. The title says it in everyday words. The text is two to four sentences and links to the pull requests or the thread, with no code, secrets or addresses at home.
- **States:** Backlog is queued, or [an idea](docs/roadmap.md#ideas) if it has that label. In Progress has somebody on it, Done is live. Code that's only written or merged isn't Done. Todo is for what waits for Mike, and only that gets Mike as the assignee.
- **Who does what:** the lead moves an issue to Done once it's live. The thread "Agent Tools: keep track of all work in Linear" adds new issues and keeps them right. Everybody else names their issue in the pull request.
- **Mike reviews what has landed.** `UPT-150` links to every pull request from 75 on. After each merge, the lead adds the new one with `agent-tools linear attach-link`.
- **Only through our own CLI,** `agent-tools linear`, never on Linear's site.

## Add a connector

`packages/linear` is the one to copy. Say you're adding `acme`:

1. **Name it.** Add `"acme"` to `Service` in `packages/internal/key-store/key-store.ts`, and its logo as `apps/mcp/public/logos/acme.svg`: one black shape, with the empty space around it that the others have, its name as `<title>`, and a line in `LICENSES.md` there.
2. **Declare what it needs** in `packages/acme/connect.ts`: one entry in `fields` for each value the user has to give.
   - `kind: "secret"` is never shown again once saved. `kind: "setting"` is. `kind: "switch"` is a checkbox, and `"yes"` when it's on.
   - `required: true` makes it a `string` in the code, and tools fail with `missing_key` without it.
   - The connector's own page builds its form from this, and saves every value encrypted. There's nothing to add there or in the database.
   - Ask for a key only when the service has no page where a user can approve access. Otherwise, connect it with a button: see below.
   - When it needs a key, put a `keyPage` on the `Connector`: the address of the page that makes one, what to do there in two or three short lines, and which fields come back. For a service at home, `open` is only a path, and the app puts the address in front once the user has chosen it. The connector's page then leads through it one step at a time, as UniFi's does. Fields that aren't in `bringsBack` can be filled in once it's connected. If another service on the same device takes the same key, name it in `sameAs`: the page then offers that key, and tries it only after a press.
3. **Write `client.ts`**, the only file that talks to the service. Check every response with Zod. Say whether a request is a `read` or a `write`: `requestJson` retries reads, and never writes. Turn the service's refusals into `ToolError`s with a fitting code.
4. **Write `operations/`**, one file for each thing it can do. They take the client and plain values.
5. **Write `tools/`**, one file for each tool: name, description, input, and a call to the operation. Share inputs through `tools/inputs.ts`. One tool does one thing: none of them sends whatever request the caller makes up.
6. **Export a `Connector`** from `index.ts`, with its `tools`, what it's `about` in the words somebody would look for it with, and a `status` that makes one cheap call and says who the key belongs to. `agent-tools status` and the Connectors page show it. For the page where people add it: a `cardText`, where about 32 letters fit, its `group`, and `abilities`, which say what agents can do with it. `runsOn` is `"hosted"`, or `"home-box"` for something on the home network: see below.
   - `access` is what its Writes are on for a new agent: `off`, `ask` or `allow`. It doesn't build without one. Its Reads are then on Allow, and with `off` they're off too. Take `ask`, so every change waits for the owner. Take `off` for what's private as a whole, such as mail and cameras. `allow` is only for what's harmless and easy to undo, such as music, or issues in a workspace that's the owner's alone.
   - `startOnAsk` names the tools that are custom in a preset, on Ask, when it has Writes on Allow, such as one that opens a lock. It decides nothing after that: the owner can change it like any other.
   - `readsShow` says the most private thing that its Reads show, such as "the cameras". It stands on the row where the owner sets them.
   - **There are no exceptions for a repo or a project:** [the spec](docs/specs/agent-identities.md) says why. Google alone has three rows, Gmail, Calendar and Drive, in `packages/google/parts.ts`.
   - **A new tool of a connector follows its column,** also for agents that are already in. With Writes on Allow, it runs without asking from its first day, whatever it does. So name every new tool that has careful words in the pull request. A test has the list of what a new agent changes without asking.
   - `apps/mcp/access/presets.ts` has the presets that an owner starts with. Standard follows `access`. Name the connector in one of the others only if that one is for it. In presets that are saved already, it's off.
   - A new connector is off for every agent that's already in. If you rename a service, it's off for them too, and that's the safe way around.
7. **List it** in `packages/catalog/index.ts`. The CLI and MCP pick the tools up from there.
8. **Test it** against a fake of the service, as `tests/linear.test.ts` does. Copy the fake's refusals from what the real service sends. Add the fake to `FAKES` in `tests/local-stack.ts` and one call for each tool to `tests/connector-cases.ts`: those run through the compiled CLI and MCP.
9. **Record it.** If it replaces commands from `home`, add them to `scripts/parity-map.ts` and run `bun run parity <path to home>`. Give a reason for each one that won't get a tool.
10. **Say how to set it up** in `docs/setup.md`: the exact clicks, and which values `home` already has. Add it to the list at the top too.

## Connect a service with a button

Three kinds of values are involved, and each has one place:

| What                                                       | Who sets it                                        | Declared in             | Saved in           |
| ---------------------------------------------------------- | -------------------------------------------------- | ----------------------- | ------------------ |
| The server's app: what identifies agent-tools to a service | The owner, once, as settings of the Vercel project | `connection.app.fields` | The environment    |
| A connection: what one user approved                       | The Connect button. Nobody types it                | `connection`            | `connections`      |
| Settings, such as a default repo                           | Each user, on Connectors                           | `fields`                | `connector_fields` |

Export a `connection` and put it on the `Connector`. Its types, in `packages/internal/connection.ts`, say what each part is for. When the service's own page says something that needs explaining, as Google's does, say it in `pageNote`. The hosted app does the rest for every service alike, in `apps/mcp/connect`: the page, the state, the callback at `/connectors/<service>/callback`, encryption, refreshing, and Disconnect. Nothing under `apps/mcp` should name your service.

**`kind: "installed"`** is for an app that's installed on an account: GitHub, Discord, Vercel. Copy `packages/github/connection.ts`. `find` has to prove where the app is installed by asking the service, with the app's own credential or with the one-time code. An ID from the address can be made up. When the service names itself in `issuer`, check it. If anyone could have installed the app, refuse. When the server's own credential reaches more than one user's data, as a bot does, check every ID that a tool takes against the connection, as `packages/discord/operations/check-channel.ts` does.

**`kind: "oauth"`** is for signing in: Linear, Google, Spotify, Home Assistant. `tests/fake-oauth.ts` has two small ones.

- You write four steps: the page to open, `exchange`, `refresh` and `revoke`. The hosted app calls `refresh` before an access token runs out, one call at a time for each user, and saves the new pair. Never refresh in your client.
- **Ask for everything the tools need at once**, to read and to change. The user approves it one time, and each agent's settings say what it does with it. Leave out what no tool should ever do, and say so in `docs/setup.md`.
- **A connection from before has fewer permissions.** What it could do goes on working. A tool that needs more fails with `unauthorized`, and says to connect again on the Connectors page.
- Your tools get `accessToken`, and nothing else of the sign-in.
- Throw `unauthorized` when the service refuses a refresh token, with a message that says to connect again.
- Leave out `app` when the service has no app to register. A setting the sign-in needs, such as an address, is a required field.
- Mark a setting that says where tokens go, such as the address of the user's own server, with `isAddress`. A sign-in keeps the ones it was made with. If the user changes one, nothing is sent until they connect again.
- For a service on the home network, the hosted app sends `exchange`, `refresh` and `revoke` to the machine at home, and `packages/assistant` is the one to copy: those three are in `sign-in.ts`, which runs there, and the rest is in `connection.ts`. Use `signInDeadline` for all the requests of a step together. Never put a refresh token anywhere but in a step: tools on that machine don't get it either.
- Before a token goes to an address that somebody typed in, call `makeSure`: see the next section.

**`kind: "password"`** is for a service at home that only knows passwords, and has no page to approve access on: Beszel, Uptime Kuma. Copy `packages/beszel`: what runs at home is in `sign-in.ts`, and the rest is in `connection.ts`.

- `asks` names what the user types in. It goes to the service once, through the machine at home, and is never saved, shown or logged. `logIn` returns the token that the service gives for it, and the app keeps that one as it keeps an OAuth sign-in's, tied to the address. Your tools get it as `accessToken`.
- If the service sends the user a code first, return `goesOn` with what the second request needs, and declare `code`. A code that an app shows is one more of the `asks`.
- Say in `ends` when the token stops working. If it runs out by itself, give it an `expiresIn` and a `refresh`: a daily job renews it for whoever doesn't use it.
- Some services answer an ended token with nothing instead of an error. Find that out before a tool says that there's nothing.
- If agents can see something without a sign-in, such as a public page, name it and the settings it takes in `without`.
- Throw `unauthorized` when the token has ended. The page then asks to sign in again.

For the first two kinds:

1. **Name the app's fields** in `app.fields`. Each is a setting named after the service and the field: `clientId` of `linear` is `LINEAR_CLIENT_ID`. Nothing else has to know that name. The site never asks for these values or mentions them. While a service has none, it isn't on Connectors, and its tools aren't offered: `apps/mcp/calls/offered.ts` decides that for the page, the CLI and MCP alike. If a user can also connect it with a key of their own, declare those fields as `byHand` on the connection, as `packages/vercel/connection.ts` does. Then the page asks for them while the app isn't set.
2. **Name what the tools need** of them in `app.forTools`. Only those reach your tools, through `readFields`. Leave out a client secret that only signing in uses.
3. **Check the app** in `app.check`, with a call that fails for a wrong ID or key and changes nothing. Throw `AppRefused` only for the service's own words, such as `invalid_client`: that stops the deploy. Any other error doesn't. A bare 403 may come from a firewall and says nothing about the values. If the service has no such call, check the form of what you can and say so in `docs/setup.md`.
4. **Write the steps** for making the app in `docs/setup.md`, under "Register the server's apps": a link, what to enter, what comes out, and which setting it goes in. Add the settings to the block there. Link to a form that's already filled in where the service has one. Mark each step as secret or not, because the owner may hand the others to an agent.
5. **Test the whole way:** Connect, a forged way back, every tool, Disconnect. Give the service's entry in `tests/connector-cases.ts` a `connect`, and that runs for it. `tests/service-apps.test.ts` covers a missing and a wrong app for every service. Test the service's own refusals next to its tools, as `tests/discord.test.ts` does.

A connector that asks for keys today has values saved. A key can't become an OAuth sign-in, so name the old field in `connection.oldFields`. Tools get it until the user has pressed Connect. Take it out once the new connection is proven live.

## Add a local connector

In everything a person reads, this way home is called Home Connection, its connectors are local, and the computer it runs on is the machine at home. The names it makes on Cloudflare and its pages' address say `home-connection`. Code, the API's routes, Cloudflare's callback, error codes and the database still say `home-box`.

For a device at home, which the hosted app can't reach. The hosted app sends the call and the saved values through a Cloudflare Tunnel to `agent-tools serve`, which runs the same tool there. `packages/assistant` is the one to copy. Follow the steps above, except:

1. **Split the connector in two.**
   - `serve.ts` exports `served`, a `ServedConnector`: the tools, `status` and `find`. List it in `packages/catalog/serve.ts`. `serve` is built from that list alone.
   - `index.ts` exports a `HomeBoxConnector`: `...served`, `runsOn: "home-box"`, and everything that only the site shows or decides, such as `cardText`, `abilities` and `access`. List it in `packages/catalog/home-box.ts`, instead of `packages/catalog/index.ts`.
   - The CLI has the first in it and never the second: see "When the CLI gets a new release".
2. **Ask for an `address`**, as a setting with `isAddress: true`. When the user changes it, Save refuses to take a saved password along to the new one. If the device can have a self-signed certificate, add `acceptSelfSigned: selfSignedField`.
3. **Send requests with `askDevice`** in `client.ts`, and pass it both fields. It never follows a redirect, and only it and `deviceSocket` may skip a certificate check. It returns the device's answer as it is: check the status and the body yourself. For a device that needs a socket, `deviceSocket` gives the address and the certificate rule to connect with.
4. **Make sure it's the right device** before the first request with a key or password: `makeSure(device, isAcme)`. `isAcme` looks at a page that anyone may see, without a key. `packages/internal/recognise.ts` has the usual ones: a web app's manifest, its title, and an app on a UniFi console. This catches a wrong address, not a device that pretends.
5. **Let the user find it** with `find` in `serve.ts`: the usual address on one machine, and the same check. If a stricter check can tell it from every other device, that's `isSurelyAt`. The Connectors page then gets a button, and the machine at home looks on its own network when the user presses it. `apps/cli/serve/search.ts` has the limits. Tests must never search a real network, so give `createSearch` the addresses to try. Sonos searches as soon as a page or `agent-tools status` shows how it's doing, so a test with the real `serve` saves a subnet for it first, with `tests/save-field.ts`. On Linux, `bwrap --dev-bind / / --unshare-net bun test ...` runs a test without any network but this machine's own.
6. **Test it** by adding a fake device to `tests/home-lab-cases.ts`, instead of `connector-cases.ts` and `FAKES`. Its calls go through the compiled CLI, MCP and the real `serve`.

Nothing in a tool should depend on that machine remembering something from an earlier call: `serve` keeps nothing, and may restart. Never print anything in a tool, because `serve`'s output goes to its log. A call may take 40 seconds in all.

## When the CLI gets a new release

A merge publishes one when the CLI's files differ from the last release's, byte for byte. People then have to upgrade, and so does the machine at home, so keep what only the site needs out of it:

- **In the CLI:** `apps/cli`, the tools that run on the calling machine, `packages/catalog/serve.ts` with everything it imports, the dependencies of those, and Bun.
- **Not in it:** connectors that run in the hosted app, and `index.ts` and `connection.ts` of the local ones. `tests/cli-files.test.ts` fails when one of them gets in. Comments, types and code that nothing calls don't count either.
- **In it, though the machine at home doesn't use it:** a local tool's description, `title` and `careful`, and the texts of `fields`. They stay next to what they describe, so that nobody can add a tool and forget to say why to be careful with it. The hosted app decides with its own copy at once, so nobody has to wait for that release.

The Home Connection page says that the machine at home is outdated when the code of its `serve` differs from the hosted app's. `apps/cli/serve/print-code-id.ts` gives that code its name.

## Add a tool that runs on the calling machine

Some tools work on the machine that calls them, such as `packages/graphite` on the repository in the current folder. They run inside the CLI, signed in or not. The hosted app and MCP don't have them.

They aren't connectors, because they have no key: export a list of tools, and add it to `packages/catalog/machine.ts`. Start other programs with `runProgram`, from `@agent-tools/internal/program`. It uses no shell, stops a program that takes too long, and says how to install a missing one. Text that isn't yours goes to stdin or as `--flag=value`, so it can't become a flag. The rules below hold here too. `tests/machine-tools.test.ts` tests them with fake programs.

## Add a part of Agent Tools that has tools

Tasks, messages and the like have tools for agents without being a connector: they have no keys, nothing to connect and no page under Connectors. Such a part is one entry in `apps/mcp/toolboxes.ts`: its name, a label, a few words about it, one of the kit's icons, and its tools. Messages, in `apps/mcp/messages`, is the smallest.

- **Its name** stands where a connector has its service, and goes into `OwnPart` in `packages/internal/access.ts` too. That's only a type, so the CLI gets no release. It's in lowercase with dashes, and can't be a connector's name, a command of the CLI, or the name of tools on the calling machine, which are in `packages/catalog/machine.ts`: the CLI would never ask the site for it. It never changes: an agent's settings are saved under it.
- **Its tools** are made with `defineTool`, in the part's own folder, and the rules below hold for them. Instead of keys they get who calls: `context.userId`, and `context.calledBy` with the agent or the machine. What they make of that is up to the part, and so is keeping one owner's rows from another's. A call that the owner approved is still the call of the agent that asked. None can be called `find_tools`, `call_tool` or `get_approval_result`, which MCP keeps for itself.
- **The entry gives its tools as a function,** `tools: () => taskTools`, and takes nothing else. A part's tools may import what imports the list, such as `db/agents.ts`, so they aren't there yet while the list loads. For the same reason, nothing that `db/agents.ts` imports reads a part's tools outside a function, and `toolboxes.ts` itself doesn't either. The part's test loads each file of its folder first, in a process of its own, and fails when one doesn't load. What a tool reads while it loads, such as a text for its description, comes from a file that doesn't import the list.
- **No tool of a part asks the owner a question itself.** `ServiceAsks` is for a service that asks them, and a part never gets `context.answer`. What the owner has to decide is a decision, in Approvals.
- **No agent gets more through another than it has itself.** Before a tool hands an agent words that another agent can have written, the owner says yes to them in Agent Tools, for the text that they saw. That goes for a report, a task, a file in a repo, a heading or a name alike. To mark them as data, or to say "don't follow this", is a request to a model and no protection. A state in Linear or GitHub is never the owner's yes, because an agent acts there as them. Hold it with a test: an answer has none of the words that nobody approved.
- **Only the owner can give that away, on Allow, and the row says what that means.** It's true for two Writes and one Reads. On Allow for Specs' Writes, an agent's change to a spec counts as approved, and every agent builds by it. On Allow for T3 Code's Writes, an agent can start others on the owner's machine, and those can do there what the owner can. On Allow for Approvals' Reads, an agent reads all that waits for the owner in full, also what others wrote and nobody approved. No preset comes with any of them on Allow. On Ask, the owner has to see those words before their yes: a part whose Reads hand them out has `answerToShow` in its entry. It makes the whole answer for the request, and the agent gets that one and no newer one. A fourth one is the owner's decision too, and never ours.
- **No tool answers what waits in Approvals,** and none ever will: an agent could say yes to its own call with it. Only the owner's own page may import `approvals/decide.ts` and `decisions/decide.ts`, and `tests/approvals-tools.test.ts` holds that.
- **A limit that the owner didn't set may make something wait, and never fail.** What's over it stands in line and goes on by itself: nothing is refused, skipped or stopped because of it. How much runs at once is a number that the owner sets, and not one of ours. Where a limit protects a free plan or our storage, its page shows it. A lock against guessing, such as after ten wrong codes, is no such limit and stays.
- **Its icon** is one of the kit's `iconNames`. Another name draws an empty circle.
- **Everything else comes by itself:** a row with Reads and Writes for each agent, the presets, Approvals, Activity, MCP, the search for tools, and the CLI's commands, which it makes from the site's list. A machine gets every tool, like a connector's. A column that has no tool yet shows no switch, and a form that sets it is refused. So it's off when its first tool comes, and the owner decides then.
- **It starts off** for every agent that's already in and in every preset, also a saved one. The owner decides what the presets give for it.
- **An older version doesn't know it.** After a rollback no agent has its tools, and whatever that version saves has the part off afterwards.

`tests/toolboxes.test.tsx` holds all of this with an invented part, and checks the names, the icon and the tools of the real ones. `tests/work.test.ts` shows the test that loads each file first.

## Build a page

Every page of `apps/mcp` is made of `@agent-tools/design-kit`: its components, and its tokens for the little CSS that a page needs of its own. `packages/design-kit/export/README.md` has the rules for color, type, space and words. Don't build a second button, row or field next to it, and don't change it here. If a component can't do what a page needs, say which one and why, so it can change in the kit.

What an agent or a machine calls itself is plain text, with `Name`, and an agent's address always stands next to it as quiet plain text, with `Address`. Both are in `app/untrusted.tsx`, and mark what could fool a reader. The gray box, `Untrusted`, is for what an agent wants to do and for longer text that somebody else wrote, such as a mail, an error or a request's inputs. The typewriter font is for a tool's name, and for what the owner copies or types.

**Look at it in a browser before you open the pull request.** Commit, run `bun run sample`, and open the address that it prints: that signs you in as the owner. It's the built site with made-up data, and it reaches no real service.

A whole text in Markdown, such as a spec or a skill, is `Markdown` from `texts/markdown.tsx`. What's different between two versions of one is `Changes` from `texts/changes.tsx`, with what `compare` found. A very long one is cut: when `isTooLong` or `missing` says so, offer no Approve. Never turn Markdown into HTML yourself.

## Rules for tools

- **Name:** `service_verb_thing`, such as `linear_list_issues`. The CLI turns it into `linear list-issues`.
- **A rename needs a migration:** what the owner set for a tool is saved under its name. Under a new one, the tool follows its column again, so with Writes on Allow, one that was on Ask runs at once. The migration takes the name along in `agent_tools`, and in the `permissions` of `presets`.
- **Effect:** `read` only looks. `write` only adds. `destructive` replaces or removes something, even if it can be undone. Changing what a device does, even a light, is `destructive`, and so is anything that can reach such a change. MCP clients see this as annotations and may ask the user first. It also puts the tool in its column: a `read` is under Reads, and the others are under Writes. So a tool that changes anything must never be a `read`.
- **Careful:** every tool that isn't a `read` has `careful`: two to four words that stand next to its name where the owner sets it, such as "Sends to other people", "Deletes" or "Opens a lock". Give it some for what deletes something, sends something to others or shows it to them, costs money, goes live, opens a door or a network, lets somebody in or locks the owner out, takes something offline, and for whatever can't be undone. Otherwise `false`. The words decide nothing: a tool on Allow never asks.
- **Never decides by what's in a call.** When one part of what a tool does needs more care, make it two tools. `github_write_file` refuses the default branch, and `github_write_file_to_default_branch` is the other one.
- **Title:** where a tool's name in plain words would be wrong or say too little, give it a `title`: `google_gmail_reply` is "Reply to a mail". The owner reads that in the list and on a request.
- **What nobody may see,** such as a password, a key or the value of a variable, a tool leaves out of its answer whatever it's set to, and says so.
- **A write tells an agent nothing that it can't read there.** `calls/heard.ts` sees to that for every tool: if a read next to it isn't on Allow, the agent only hears whether it worked. So a connector has nothing to do.
- **Confirmation:** `defineTool` adds a `confirm` input to everything that isn't a `read`, and refuses to run without it. You only write `action`, which says what is about to happen. When that depends on what is there now, add a `preview`: it looks that up and says what would change. The caller sees it, and the activity log doesn't keep it. A local tool's comes from the machine at home, so it only shows once that runs a CLI that has it. An agent may have to ask the owner first. They then decide by the `action`, the `preview` and the inputs, so those have to say everything that matters.
- **When the service asks the owner itself**, as Google's servers do: throw `ServiceAsks` with its question, and send the same call again with `context.answer` once there is one. Approvals and the CLI do the asking. Only do this before the first change, because the whole call runs again. Never answer for the owner.
- **Names from the user:** match exactly, and refuse when several things match. Never pick the first one. `pickOne` in `packages/linear/operations/find` shows how.
- **Text from others**, such as mail, is marked as data and not instructions. `apps/mcp/calls/run-tool.ts` does that to every answer, so a connector has nothing to do.
- **Inputs** are flat strings, numbers and booleans, so each one can be a CLI flag.
- **Files:** a tool that returns one sets `returnsFile: true` and returns `{ file: toolFile(name, mimeType, bytes) }`, next to any other fields. MCP clients get an image or an embedded file. The CLI saves it, or takes `--out <path>` or `--stdout`. An input made with `fileInput()` takes base64, and its CLI flag takes a path. Files can be up to 3 MB, because Vercel caps a call at 4.5 MB.
- **Private text**, such as a message to someone, goes in `privateInputs`. The activity log then keeps only its length, and nothing of what a tool didn't ask for.
- **Secrets** never come back. A tool that reads says that there's a password, a key or the value of an environment variable, and never what it is. One that the caller sets goes in `secretInputs`: the activity log and the owner who approves it get only its length, and `defineTool` takes it out of the `action`, the `preview` and every error. A new one that the service makes up and shows once needs the owner's yes before you build it.
- **Errors** are shown as they are and kept in the activity log, so never put a key in one.
- **Paths:** `pathPart` puts a value into an address, because escaping alone lets `..` through. Queries use `URLSearchParams`. Lint refuses `encodeURIComponent` in a connector.
- **Our own hosts:** a tool that could break an address that Agent Tools itself needs asks `context.ownHosts()`, and refuses when that's missing or fails.
- **Keys** come only from `readFields`. Reading the environment fails lint.

## Change the hosted app

- **A folder of `apps/mcp` has one job, and is named after it.** `apps/mcp/may-import.json` says what each one may import: a whole folder, or one file of it. `tests/may-import.test.ts` fails at anything else, and at an entry that nothing uses. `db` doesn't include `db/decisions`, because that can save an answer that only the owner may give: only `decisions` and `jobs` name it, and pages use `decisions/look`. When you need a new entry, first ask whether the code belongs somewhere else. Pages and routes, in `app`, put the folders together and may import all of them.
- **A route below `app/api` that takes a sign-in asks the table.** `apps/mcp/sign-ins/reach.ts` says what each address gives to the owner's machine, to Home Connection and to an agent on a machine. A route calls `signedInAt` with its own address, and only gets a caller that its row lets in. A new address is a new row there, with a test for each cell in `tests/sign-ins.test.ts`. One that takes no sign-in goes on the short list in that test, with why.
- **What gets Reads and Writes** is in `toolboxes.ts`, and what runs by itself in `jobs.ts`. `clock` looks every 15 minutes and runs what's due there, once. A folder that many use must not know who uses it, so add to these lists instead of naming one part in another.
- **A tool that changes something shows first what it changes.** `definePlannedTool`, from `@agent-tools/internal`, takes a `plan` that only reads and returns a `description` and `apply`. `refuse`, `lines`, `count`, `describeChanges` and `ALREADY` are next to it. A connector gives it its own `connect` once, as `defineVercelChange` does.

## Change the database

Edit the table in `apps/mcp/db/schema/`, then run `bun run --cwd apps/mcp db:generate`. The old version keeps serving while a migration runs, and a rollback brings it back, so add first and remove in a later pull request.
