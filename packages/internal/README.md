# Shared tool and connector contracts

This package owns the types and helpers that let connector tools run through the [hosted app](../../apps/mcp/README.md) or the [CLI](../../apps/cli/README.md). It must never hold installation credentials, decide what an agent may use or depend on a specific connector or app. [Back to Agent Tools](../../README.md).

- [index.ts](index.ts) is the public entry point within this workspace. [tool.ts](tool.ts) defines tool inputs, effects, confirmations and results. [planned.ts](planned.ts) lets a tool describe the changes it plans before applying them. [Tool rules](../../AGENTS.md#rules-for-tools)
- [connector.ts](connector.ts) and [connection.ts](connection.ts) define connector, field and connection contracts. The apps provide the tool context and credential storage. Connectors obtain their fields through that context. [Connection guide](../../docs/connect-a-service.md) · [Agent permissions spec](../../docs/specs/agent-identities.md)
- [http.ts](http.ts) handles shared JSON requests. [device.ts](device.ts) handles connections to local devices, including the device certificate policy. Connectors must keep certificate exceptions in the local device transport. [Home Connection spec](../../docs/specs/home-connection.md)
- [api.ts](api.ts) defines API-tool types shared by [the generator](../api-tools/README.md) and runtime. [program.ts](program.ts) starts external programs for calling-machine tools without a shell. [API tools spec](../../docs/specs/all-api-tools.md) · [Machine-tool tests](../../tests/machine-tools.test.ts)
