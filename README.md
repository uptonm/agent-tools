# Agent Tools

Agent Tools gives agents access to connected services through a CLI and a Model Context Protocol (MCP) server. The owner uses the web app to connect services, set each agent's access to Off, Ask or Allow, answer approval requests, and inspect activity. The hosted app checks calls and runs hosted connectors. Home Connection runs local connectors on a separate machine through a tunnel. A few CLI tools, such as Graphite and text to speech, run directly on the machine invoking them.

## Try it locally

Use the Bun version in [package.json](package.json). The local stack also uses Node.js (see the version in [the hosted app manifest](apps/mcp/package.json)) and OpenSSL.

```sh
bun install
bun run local
```

The local stack builds the CLI, starts the app with an embedded PostgreSQL instance and fake services, and prints sign-in instructions. To explore the web app with sample data on Linux with `bwrap`, commit your changes and run `bun run sample`. Before opening a pull request, run `bun run check:quick`. For the full suite and when to run it, see [the contributor guide](CONTRIBUTING.md#test-it-without-waiting-twice).

For a real installation, start with [hosted app setup](docs/setup.md#hosted-app-setup) or [install the CLI and sign in](docs/setup.md#install-the-cli-and-sign-in) if you already have an instance. Use `agent-tools who` to check which identity a call uses and `agent-tools --help` to explore commands. Agents can discover permitted tools with `agent-tools find-tools <words>`. For command examples, see the [CLI skill](apps/cli/skill/SKILL.md). MCP clients connect to `/api/mcp` using the [agent setup guide](docs/setup.md#connect-one).

## What you can use

| Area                       | Where to start                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Approvals and agent access | Set access in Agents, review calls set to Ask and other owner decisions in Approvals, inspect calls in Activity, and manage browser delivery in Notifications. CLI sign-ins can count as the owner or use an agent's permissions, depending on how they were set up. [Agent permissions](docs/specs/agent-identities.md) · [CLI identities](docs/specs/cli-identities.md)                                                                                                                     |
| Connectors                 | Connect cloud services or local devices. Generated API tools supplement handwritten tools and start Off for every agent. GitHub uses an App installation for repository access and a separate personal access token for supported calls that require one. The Clerk connector covers Development. Production connector support and invitations are planned. [Setup](docs/setup.md) · [API tools](docs/specs/all-api-tools.md) · [GitHub](docs/setup.md#github) · [Clerk](docs/specs/clerk.md) |
| Agent Tools' own tools     | Agents can use tools for Tasks, Specs, Approvals and other parts of the app when granted access. They can also inspect their own tool access, update their profile and request permission changes. [Toolbox registry](apps/mcp/toolboxes.ts) · [Agent profiles and access](docs/specs/agent-identities.md#an-agents-own-profile-and-access)                                                                                                                                                   |
| Specs and artifacts        | Specs keeps track of approved text from connected repositories. Artifact tools list and read existing Markdown and HTML in private Cloudflare R2 storage and can share a specific version with owner approval. Uploads and a dedicated Artifacts page are planned. [Specs and Artifacts](docs/specs/specs-and-artifacts.md)                                                                                                                                                                   |
| Tasks and machines         | Tasks shows queued and running work. Machines shows worker capacity and provides cordon and drain controls. Registered MacBook workers can use a power helper to report whether they are ready for new work. Home Connection shows the tunnel and local connector status. [Tasks](docs/specs/tasks.md) · [Workers and machines](docs/specs/starting-work.md) · [Home Connection](docs/specs/home-connection.md)                                                                               |

## How work ships

1. **Idea and spike.** Track the idea in Linear. Use a spike to answer open questions before turning the findings into build tasks. [Roadmap and ideas](docs/roadmap.md#ideas) · [Research runs](docs/specs/tasks.md#start-from-a-tasks-page)
2. **Plan and queue.** Put the tasks and dependencies in a plan and submit it for approval. The queue dispatches approved work to eligible workers as capacity opens. [Plan approval and queue rules](docs/specs/tasks.md#your-yes)
3. **Pull request and merge.** Work on a branch and open a PR. Queue workers report the green PR and follow the queue's merge decision. Builders merge their own eligible PRs using a merge commit once the required checks pass. Merge `main` into the working branch if it falls behind, then check the updated commit. The owner handles designated merges and approvals. [Merge rules](docs/specs/tasks.md#from-a-pull-request-to-the-main-branch) · [Contributor guide](CONTRIBUTING.md)

## What happens on a merge

Report the merge to the queue and verify the deployment. GitHub checks eligible changes on `main` before deploying the hosted app. A CLI release follows when its build changes. [CI, deploy and release workflow](.github/workflows/ci.yml)

<a id="when-githubs-minutes-are-used-up"></a>

Historical manual deploy instructions have been superseded by the current [checks and merge rules](CONTRIBUTING.md#test-it-without-waiting-twice).

## Find your way around the repo

| Path                                  | What belongs there                                                                                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [apps/cli](apps/cli)                  | CLI commands, tools that run on the calling machine, and the `serve` process for Home Connection                                                                                                       |
| [apps/mcp](apps/mcp)                  | Next.js app, owner pages and API routes in [app](apps/mcp/app), permission checks, queue and storage                                                                                                   |
| [packages](packages)                  | Service connectors, shared tool contracts in [internal](packages/internal), generated catalogs in [catalog](packages/catalog), and the [design kit](packages/design-kit/README.md) used by the web app |
| [tests](tests) and [scripts](scripts) | Tests and the fake local stack, plus scripts for generating catalogs and preparing PR evidence                                                                                                         |

Start with [the specs](docs/specs) for behavior and check each spec's status for planned work. Read [the decisions](docs/decisions.md) for why choices were made and [the roadmap](docs/roadmap.md) for what comes next. [AGENTS.md](AGENTS.md) covers implementation rules. [CONTRIBUTING.md](CONTRIBUTING.md) covers issues, checks and pull requests.
