# agent-tools

One list of tools, usable from a CLI and from an MCP server.

```
apps/cli           catalog -> commands, compiled to one binary with Bun
apps/mcp           catalog -> MCP tools, a Next.js route at /api/mcp
packages/internal  defineTool, KeyStore, HTTP, errors
packages/catalog   the one list of tools
packages/linear    client.ts (the only file that talks to Linear), operations/, tools/
lint               the Biome rule that keeps key reads inside key stores
tests              checks that span the apps
```

## Run it

```sh
bun install
bun run check        # types, lint, tests
bun run build:cli    # writes dist/agent-tools

LINEAR_API_KEY=... dist/agent-tools linear list-my-issues --limit 5
LINEAR_API_KEY=... bun run --cwd apps/mcp dev    # http://127.0.0.1:3000/api/mcp
```

The MCP route only answers requests from this machine until Clerk sign-in exists.

## Add a tool

Define it with `defineTool` in its connector's `tools/` and add it to the connector's list. Both apps pick it up from the catalog. A tool gets keys only from `context.keys`; reading the environment anywhere else fails lint.
