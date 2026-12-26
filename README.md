# agent-tools

One list of tools, usable from a CLI and from an MCP server. A hosted app, https://tools.uptonm.dev, makes every call to a service and holds every connector key. Machines hold only a token of their own, which the owner can revoke.

```
apps/cli           commands for the hosted app's tools, compiled to one binary with Bun
  home-connection/ sets up the machine at home that `serve` runs on, and looks after it
  serve/           runs local tools on the machine at home, for the hosted app, and keeps its tunnel open
apps/mcp           the hosted app, on Next.js. may-import.json says which folder may use which, and a test holds it to that
  toolboxes.ts     the one list of what has Reads and Writes for an agent: every connector, and each part of Agent Tools itself that has tools
  decision-kinds.ts the one list of what else can wait for the owner, such as a suggestion
  jobs.ts          the one list of what runs by itself, each when it's due
  access/          who may do what: permissions, presets, and which tools an agent sees
    may-call.ts      the one place that says whether a call runs, has to be approved, or is refused
    permissions.ts   Off, Ask or Allow, for each column and for a tool by itself
    older-levels.ts  what the version before this one had, so that a rollback lets no agent do more
  app/             pages, and the API the CLI and MCP clients call. Those in (modules) are inside the frame
  approvals/       what an agent has to ask first: saving the call, the owner's decision, the agent's answer
  auth/            clerk.ts (the only file that asks Clerk who someone is), machine tokens
  calls/           one call of a tool, from the CLI or over MCP
    call-tool.ts     the one way for a caller to use a tool, so every call is checked and logged
    tool-context.ts  the only values a connector's tools get: their own service's, to read
  clock/           looks every 15 minutes, from vercel.json, and runs each job that's due, once. It leaves the database asleep while nothing is
  connect/         the Connect buttons, one way for each kind of service
  db/              the only code that talks to Neon: schema/ with one file for each part, migrations, the server's apps, connections, keys, machines, agents, approvals, activity
  decisions/       what waits for the owner and isn't a call of a tool: saving the answer, and doing what it says once
  design/          what the design kit has nothing for: the frame's own sizes, and parts that haven't moved to it yet
  frame/           what stays around every page. modules.ts is the one list of the site's modules: a new one goes there
  home-box/        Home Connection: sends local calls through a Cloudflare Tunnel to `agent-tools serve`
    setup/         sets that tunnel up, for the owner only
  inbox/           everything that waits for the owner, in one order and as one number, and the tools of an agent that may read it
  messages/        what agents ask the owner to do or to answer, and what came of it
  notify/          notifications on the owner's devices
  public/logos/    one file for each service
  queue/           Tasks: gives the tasks of the owner's Linear projects to workers, as many at once as they set, and knows how each run went. Only it uses workers/
    look.ts          one look: how each run is doing, and the next task where a place is free. Pause and the number of workers are checked right before each start
    kinds.ts         what it puts in front of the owner: "Start this plan?", a worker that waits for them, and a task that failed twice
    linear.ts        the only file that gets to their Linear, and github.ts the only one that gets to their GitHub
  repo-texts/      Specs: a copy of the Markdown files in docs/specs of every repo, what the owner approved of them, and saving a change after their yes. for-agents.ts says what an agent gets
  server/          what the app needs to run at all. settings.ts is the only file that reads the environment
  services/        how the site shows a service: its logo, and whether it's cloud or local
  suggestions/     what agents want to change in a text, until the owner has answered
  texts/           shows a text that an agent may have written, safely, and what changes in it
packages/internal  defineTool, connector fields and connections, KeyStore, the CLI's contract with the hosted app, HTTP, errors
packages/catalog   the one list of connectors and their tools
packages/design-kit  Mike's design system, and what every page is made of
packages/graphite  Graphite's gt, and
packages/tts       text to speech: these two run inside the CLI, on the machine that calls them
packages/<service> one connector each: client.ts (the only file that talks to the service), operations/, tools/
docs/setup.md      the steps to connect everything, in order
docs/roadmap.md    what comes next, in order
docs/decisions.md  what Mike decided, and why
docs/research      what workers need, and tools by others that could help. Only ideas
scripts            writes docs/parity.md, the list of what's ported from home
  pull-request/    makes the text of a pull request: what changed, in pictures and in numbers
lint               the Biome rule that keeps connectors from reading keys themselves
tests              end-to-end tests, and the local stack they run on
```

## Run it without any accounts

```sh
bun install
bun run check          # types, lint, tests
bun run check:quick    # types, lint, and the tests that your change can reach
bun run local          # builds the CLI, starts the hosted app, prints how to sign in
```

Install, check, dev and build prepare the tool catalogs from the inputs in the
checkout. Run `bun run generate` to refresh them directly after editing a
connector's registration or API rules.

All of them use the production build and a real Postgres. Clerk and the services behind the tools are fakes. They need `node` and `openssl`.

## Set up the real thing

1. **Clerk.** Create an application, turn on its production instance, and make that invite-only. Create your own user. [Production needs a domain you own](https://clerk.com/docs/guides/development/deployment/vercel). A development instance also works on `*.vercel.app`, which is enough to try it out.
2. **Vercel.** Create a project with `apps/mcp` as its root directory. Turn preview deployments off. Add Neon from the Vercel marketplace, connected to production only. That sets both `DATABASE_URL` settings.
3. **Settings.** Add the rest of these to the Vercel project:

| Setting                             | Value                                                                             |
| ----------------------------------- | --------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | From Clerk's API keys page                                                        |
| `CLERK_SECRET_KEY`                  | With a `pk_live_` key: from Clerk's API keys page                                 |
| `CLERK_DEVELOPMENT_SECRET_KEY`      | With a `pk_test_` key: the same, from the development instance                    |
| `OWNER_USER_ID`                     | Your user ID in Clerk, `user_...`. All you save is kept under it: never change it |
| `CLERK_OWNER_ID`                    | With a `pk_live_` key: your user ID at that instance. Only this user gets in      |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`     | Only if you sign in on a site of your own, not on Clerk's page: its address       |
| `KEY_ENCRYPTION_KEY`                | Output of `openssl rand -base64 32`. Without it, saved keys can't be read         |
| `DATABASE_URL`                      | Neon's pooled address                                                             |
| `DATABASE_URL_UNPOOLED`             | Neon's direct address, only used for migrations                                   |
| `WEB_PUSH_PUBLIC_KEY`               | Only for notifications: the public half of a key pair                             |
| `WEB_PUSH_PRIVATE_KEY`              | Only for notifications: the private half                                          |

The last two make the site send notifications when something waits for you. Without them, no page mentions notifications. With only one of them, or two that don't fit, the build stops. This prints a pair that fits, each half as the setting takes it:

```sh
node -e 'const k = require("crypto").createECDH("prime256v1"); k.generateKeys(); console.log("WEB_PUSH_PUBLIC_KEY=" + k.getPublicKey("base64url")); console.log("WEB_PUSH_PRIVATE_KEY=" + k.getPrivateKey("base64url"))'
```

With another pair, every device has to be turned off and on again, because a browser only takes notifications from the pair it was turned on with.

Leave **Enable access to System Environment Variables** on, and give the project only one domain of your own. The app reads its own address from `VERCEL_PROJECT_PRODUCTION_URL`, to keep the Cloudflare tools away from the DNS records it needs itself, and to accept only sign-ins that were made for it. Without it, they change no records, and no page opens. With a second domain, Vercel only names the shorter one, and the other isn't protected.

4. **Deploys from GitHub.** Trust this repo's `main` branch to deploy, so no token has to be stored:

```sh
vercel oidc-policies create --name agent-tools-main --project agent-tools --command deploy \
  --issuer https://token.actions.githubusercontent.com --claim aud=https://github.com/uptonm \
  --claim repository=uptonm/agent-tools --claim ref=refs/heads/main
```

5. **Deploy.** Merge to `main`, or run `vercel deploy --prod` from the repo's root. Both create the tables. A changed setting only takes effect after a deploy. The build first asks Clerk whether its settings belong together, and stops if they don't. The check alone is `bun run --cwd apps/mcp check-clerk`, with the settings in the environment.
6. **Register the services' apps.** `docs/setup.md` says [how, and which settings to save](docs/setup.md#register-the-servers-apps). A service without them isn't offered. The build checks them too, and names the ones that are wrong. The check alone is `bun run --cwd apps/mcp check-apps`, with the settings in the environment.
7. **Use it.** Open the app and connect Linear under Connectors. Then run this, open the link that `login` prints, and pick **Count it as me** there:

```sh
bun run build:cli
dist/agent-tools login --app https://tools.uptonm.dev
dist/agent-tools status
dist/agent-tools linear list-my-issues --limit 5
```

That sign-in counts as you, because you picked that. As the page offers it first, it counts as an agent called Unnamed, which may do what you pick for it: [docs/setup.md](docs/setup.md#a-machine-where-nothing-counts-as-you) says when that's right. An agent that runs on the machine gets one of its own with `agent-tools agent add <name>`: you open the link it prints and pick what it may do. `agent-tools who` says who a call is from. [docs/setup.md](docs/setup.md#an-agent-on-a-machine) has the rest.

Commands that change something need `--confirm`. A flag set to `-` takes its text from what you pipe in: `cat body.md | agent-tools linear comment-on-issue --issue ENG-1 --body - --confirm`.

`graphite` and `tts` run on your machine, without a login. [docs/setup.md](docs/setup.md#graphite-and-text-to-speech) says which programs they need.

Agents connect to `/api/mcp`. They sign in at Clerk, where the owner approves each one. It then waits until the owner lets it in on `/agents`, with the settings of a preset or others. Each agent has a page of its own there, which changes what it may do. One button there pauses them all. `docs/setup.md` has the steps. A machine's token works there too, as the bearer. It has no limits there or in the CLI: [Machines](docs/setup.md#machines) says what that means. The token of an agent on a machine works there as well, with what the owner picked for it.

## What happens on a merge

[`ci.yml`](.github/workflows/ci.yml) runs every test in six parallel parts, checks types and lint, and builds the CLI on each pull request and on `main`. The tests that start the hosted app share a build within each part, with fresh servers and databases for each fixture. On `main`, deploy and release follow the checks.

1. **Deploy**, only if the checks passed. They run again on `main`, whatever the pull request passed with. Vercel builds the app, runs new migrations and then goes live. If the build or a migration fails, the old version stays up.
2. **Release**, only if the CLI changed: CI builds the last release's number again and compares the bytes. It's numbered `v1`, `v2` and so on, and holds the three binaries and `SHA256SUMS`. Each binary knows its number. [AGENTS.md](AGENTS.md) says what counts as a change.

The old version keeps serving while a migration runs, so write migrations that it can live with: add first, remove in a later merge.

To go back, open the last good one in Vercel's [deployments](https://vercel.com/mike-uptons-projects/agent-tools/deployments) and select **Instant Rollback**. It takes seconds, and that deployment still has the settings it was built with. **From then on, merges look fine and don't go live**, until a newer deployment is made live with `vercel promote`. An older version also doesn't know what came after it: one from before all agents could be paused lets them go on, and gives Home Connection's own sign-in every tool. Revoke that one on the Machines page first if that matters. One from before the switches for GitHub's repos doesn't know them, so the tools reach every repo again that the App sees. GitHub's own list still counts.

### When GitHub's minutes are used up

This was the manual deploy process before the full checks on GitHub were restored. It does not replace the current rule to merge on green. It takes a GitHub sign-in that may merge and release, and a Vercel sign-in that may deploy.

1. **Test the commit that goes live,** from a clean checkout: `bun run check:code` and every test, one part after the other. That's about 18 minutes. The pull request says that they ran there, and what came out.
2. **Build the CLI next,** before anything goes live: with the last release's number, and compare `SHA256SUMS`, as CI does. If they differ, build the next number. If it can't be built, the site isn't deployed either.
3. **Merge, then deploy** with `vercel deploy --prod` from a clean checkout of `main` that's linked to the project. The Vercel CLI uploads whatever lies around, so clean matters.
4. **Publish the CLI's release right after,** if there's a new one. Then look at the live site, as after every deploy.

One update at a time, never from two threads, and never next to a run of CI for `main`.

`agent-tools upgrade` replaces the CLI with the newest release, without a GitHub login, and `agent-tools version` says whether there is one. The hosted app gives a signed-in machine an address on GitHub's own storage that works for a few minutes. It finds it with its GitHub App, which has to be installed on this repo.

`upgrade` compares the file with the checksum that GitHub recorded when it was uploaded. That catches a download that broke or was swapped on the way. It's no protection against someone who can publish releases in this repo, or who controls the hosted app.

To install it on a new machine, press **Make an install command** on the Machines page and paste the command there. It puts the CLI in `~/.local/bin`, without sudo, adds that to your PATH if it isn't there, and signs the machine in. The code in it works once, for ten minutes, and only gives the CLI's file. v21 and older have no `upgrade`: use an install command for those too. The same goes for a machine with v29 or older that is signed out: those signed in at Clerk, and now say that they're too old.

A machine signs in without Clerk. It makes its own token, and the app only saves a hash of it. The token opens nothing until the owner says yes. The app answers with a code, and the owner compares it on the page `/device` and presses **Connect**. So a page on another site that shares the Clerk app can't let a machine in, and whoever sees the link or the code gets nothing from it.

Coding agents find it through a short [skill file](apps/cli/skill/SKILL.md) that names the services and points to `--help`. `login` writes it for Claude Code and Codex, if they're on the machine, and `upgrade` keeps it current. `agent-tools skill` writes it again, for an agent you installed later. To opt out, delete the file: `upgrade` doesn't bring it back.

An agent with its own sign-in, or a machine sign-in that counts as Unnamed, can search the tools it may use, including the ones from a service's API:

```sh
agent-tools find-tools get albums by ID on Spotify
agent-tools call-tool spotify_api_get_multiple_albums --input '{"ids":"<album-id>"}'
```

Use `--input @inputs.json` to read inputs from a file or `--input -` to read stdin. To send a file, name its input, which is marked `base64`, and its path: `--file body=picture.jpg`. Returned files can use `--out <path>` or `--stdout`. If a call needs approval, the CLI prints how to check later with `agent-tools answer <request>`. API tools require an agent whose access the owner can set.

The tab key completes services, tools, flags and fixed values. It also completes the commands `find-tools` and `call-tool` and their flags. Use search for names of API tools. Add the line for your shell to its settings:

| Shell | File                                       | Line                                                   |
| ----- | ------------------------------------------ | ------------------------------------------------------ |
| zsh   | `~/.zshrc`                                 | `source <(agent-tools completion zsh)`                 |
| bash  | `~/.bashrc`, or `~/.bash_profile` on a Mac | `eval "$(agent-tools completion bash)"`                |
| fish  | `~/.config/fish/config.fish`               | <code>agent-tools completion fish &#124; source</code> |

It completes from the tools it saw at the last command, so a new tool shows up after you've used the CLI once.

## Add a tool or a connector

[AGENTS.md](AGENTS.md) has the recipe, and [CONTRIBUTING.md](CONTRIBUTING.md) says what a pull request needs.
