# Web pages and routes

This is the Next.js route tree for Agent Tools. It owns page composition, navigation, form actions and HTTP entry points. [The hosted app map](../README.md) shows where policy and persistence live. [Back to Agent Tools](../../../README.md).

- [Root layout](layout.tsx) and [landing page](page.tsx) are the starting points for the site. [Device](device) and [renew](renew) contain sign-in flows. [CLI identity spec](../../../docs/specs/cli-identities.md)
- [Owner pages](%28modules%29) include Approvals, Activity, Agents, Connectors, Tasks, Specs, Rules and skills, Machines, Home Connection and Notifications. The [owner layout](%28modules%29/layout.tsx) puts them in the shared frame. [Navigation](../frame/modules.ts) defines desktop and phone destinations and the separate Notifications entry.
- [API routes](api) expose the HTTP surface, including [MCP](api/mcp/route.ts). A signed-in API route must use its own entry in the [sign-in reach table](../sign-ins/reach.ts). Pages and routes compose the hosted modules. They must never bypass the shared access and approval checks or write approval decisions outside the authorized decision handlers. [Agent permissions spec](../../../docs/specs/agent-identities.md)

Use the [design kit](../../../packages/design-kit/README.md) for components and tokens. [Untrusted text components](untrusted.tsx) display names, addresses and content supplied by agents or services. For a page walkthrough with made-up data, follow the [sample workflow](../../../CONTRIBUTING.md#how-the-pictures-are-made). The [specs](../../../docs/specs) describe each product area’s behavior.
