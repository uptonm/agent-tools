# Agent Tools

Agent Tools gives agents access to connected services through a CLI and a Model Context Protocol (MCP) server. The owner uses the web app to connect services, set each agent's access to Off, Ask or Allow, answer approval requests, and inspect activity. The hosted app checks calls and runs hosted connectors. Home Connection runs local connectors on a separate machine through a tunnel. A few CLI tools, such as Graphite and text to speech, run directly on the machine invoking them.

## Try it locally

Use the Bun version in [package.json](package.json). The local stack also uses Node.js (see the version in [the hosted app manifest](apps/mcp/package.json)) and OpenSSL.

```sh
bun install
bun run local
```

The local stack builds the CLI, starts the app with an embedded PostgreSQL instance and fake services, and prints sign-in instructions. To explore the web app with sample data on Linux with `bwrap`, commit your changes and run `bun run sample`. Before opening a pull request, run `bun run check:quick`. For the full suite and when to run it, see [the contributor guide](CONTRIBUTING.md#test-it-without-waiting-twice).

For a real installation, start with [hosted app setup](docs/setup.md#hosted-app-setup), [CLI sign-in](docs/setup.md#install-the-cli-and-sign-in), or [MCP client setup](docs/setup.md#connect-one). Use `agent-tools who` to check your identity and `agent-tools --help` to explore commands. The [CLI skill](apps/cli/skill/SKILL.md) has command examples.

## How work ships

1. **Idea and spike.** Track the idea in Linear. Use a spike to answer open questions before turning the findings into build tasks. [Roadmap and ideas](docs/roadmap.md#ideas) · [Research runs](docs/specs/tasks.md#start-from-a-tasks-page)
2. **Plan and queue.** Put the tasks and dependencies in a plan and submit it for approval. The queue dispatches approved work to eligible workers as capacity opens. [Plan approval and queue rules](docs/specs/tasks.md#your-yes) · [Worker disk cleanup and dispatch stops](CONTRIBUTING.md#disk-space-on-the-t3-worker-machine)
3. **Pull request and merge.** Work on a branch and open a PR. Queue workers report the green PR and follow the queue's merge decision. Builders merge their own eligible PRs using a merge commit once the required checks pass. Merge `main` into the working branch if it falls behind, then check the updated commit. The owner handles designated merges and approvals. [Merge rules](docs/specs/tasks.md#from-a-pull-request-to-the-main-branch) · [Contributor guide](CONTRIBUTING.md)

## What happens on a merge

Report the merge to the queue and verify the deployment. GitHub checks each eligible push to `main`. [Production trains](docs/deployments.md) batch green merges and publish a changed CLI after the site is live.

<a id="when-githubs-minutes-are-used-up"></a>

Historical manual deploy instructions have been superseded by the current [checks and merge rules](CONTRIBUTING.md#test-it-without-waiting-twice).

## Find your way around the repo

| Path                                                                                | Start here for                                                                                                                                                                                        |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [CLI](apps/cli/README.md)                                                           | Command dispatch, sign-in, calling-machine tools and Home Connection                                                                                                                                  |
| [Hosted app and MCP](apps/mcp/README.md)                                            | Tool calls, approvals, connectors, tasks and storage                                                                                                                                                  |
| [Web pages and routes](apps/mcp/app/README.md)                                      | Owner screens, navigation and HTTP entry points                                                                                                                                                       |
| [Packages](packages)                                                                | Connectors, the [catalog](packages/catalog/README.md), [API tools](packages/api-tools/README.md), [shared contracts](packages/internal/README.md) and the [design kit](packages/design-kit/README.md) |
| [CI](.github/workflows/ci.yml) and [production trains](.github/workflows/train.yml) | Main checks, scheduled deploys, [urgent dispatch and rollback](docs/deployments.md) and CLI publication                                                                                               |
| [Tests](tests) and [scripts](scripts)                                               | The fake local stack, checks and pull request evidence                                                                                                                                                |

Start with [the specs](docs/specs) for behavior and check each spec's status for planned work. Read [the decisions](docs/decisions.md) for why choices were made and [the roadmap](docs/roadmap.md) for what comes next. [AGENTS.md](AGENTS.md) covers implementation rules. [CONTRIBUTING.md](CONTRIBUTING.md) covers issues, checks and pull requests.
