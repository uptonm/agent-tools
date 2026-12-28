# Generated API tools

This package turns a service’s API description and connector-owned review rules into tools. [generate.ts](generate.ts) produces call definitions. [tool.ts](tool.ts) builds the runtime tools, [request.ts](request.ts) shapes requests and [answer.ts](answer.ts) filters returned data. [Back to Agent Tools](../../README.md).

Start at a connector’s `api/config.ts` for its pinned source and generation settings, `api/index.ts` for its catalog and `api/send.ts` for its service-specific transport. [Spotify’s API folder](../spotify/api) shows all three. The [builder guide](../../docs/all-api-tools.md#add-api-tools-to-a-connector) covers regeneration, exclusions and classification. [Generator tests](../../tests/api-tools-generator.test.ts) · [Runtime tests](../../tests/api-tools.test.ts)

The [hosted app](../../apps/mcp/README.md#follow-a-tool-call) controls discovery and access. The shared generator and runtime must never turn an API definition into an unrestricted request, inherit a handwritten permission for a generated tool, or expose credentials in a tool result. Each connector supplies its own reviewed calls, credentials and destination checks. [API tools spec](../../docs/specs/all-api-tools.md)
