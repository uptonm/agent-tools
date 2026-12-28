# Catalog

This package turns connector-owned `registration.json` files into runtime registries. To add or move a connector, change its registration and run `bun run generate` from the root. [Generator](generate.ts) · [Connector rules](../../AGENTS.md#add-a-connector) · [Back to Agent Tools](../../README.md)

| Entry point                                         | Consumer                                                                                                                                     |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| [index.ts](index.ts) and [home-box.ts](home-box.ts) | The [hosted app](../../apps/mcp/README.md) gets hosted connectors and the site’s metadata for local ones.                                    |
| [serve.ts](serve.ts)                                | The [CLI](../../apps/cli/README.md) gets the connectors it can run as Home Connection. A served connector contributes its `serve.ts` export. |
| [machine.ts](machine.ts)                            | Tools that run on the calling machine. The hosted app also uses this list for permission checks on agent machine tools.                      |

Never pull the hosted registry or a local connector’s site entry point into the CLI. [CLI build boundary tests](../../tests/cli-files.test.ts) · [Home Connection spec](../../docs/specs/home-connection.md) · [CLI identity spec](../../docs/specs/cli-identities.md)

## Where to start in the other packages

The shared packages have maps for [tool contracts](../internal/README.md), [generated API tools](../api-tools/README.md) and the [design kit](../design-kit/README.md). The following scopes use their current entry points and docs in place of separate README stubs.

- **Hosted connectors** ([Clerk](../clerk), [Cloudflare](../cloudflare), [Discord](../discord), [GitHub](../github), [Google](../google), [Linear](../linear), [Spotify](../spotify), [Vercel](../vercel)). Each connector’s `index.ts` names its tools and `connect.ts` its fields. [Service setup](../../docs/setup.md) covers their connection details, including [GitHub’s two credentials](../../docs/setup.md#github). Clerk’s [spec](../../docs/specs/clerk.md) explains its environment boundary, and [Google’s parts](../google/parts.ts) define its three permission rows.
- **Local connectors** ([Home Assistant](../assistant), [Beszel](../beszel), [UniFi Protect](../protect), [Sonos](../sonos), [UniFi](../unifi), [Uptime Kuma](../uptime-kuma)). Each has the same `index.ts` and `serve.ts` split. Start with its registration, [Home Connection spec](../../docs/specs/home-connection.md) and [local connector rules](../../AGENTS.md#add-a-local-connector).
- **T3 Code** uses [its connector](../t3-code/index.ts) to expose tools and [a separate worker adapter](../t3-code/workers.ts) for scheduling. Its [API README](../t3-code/api/README.md) already explains the reviewed tool surface and exclusions. [Worker spec](../../docs/specs/starting-work.md#how-t3-code-does-it)
- **Graphite and text to speech** have direct entry points in [Graphite’s index](../graphite/index.ts) and [TTS’s index](../tts/index.ts). Their placement and consumers are covered by the machine catalog above.
- The top-level `apps/` and `packages/` directories are covered by the [root map](../../README.md#find-your-way-around-the-repo). The single MCP route uses the [hosted call walkthrough](../../apps/mcp/README.md#follow-a-tool-call).
