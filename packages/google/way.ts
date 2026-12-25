/**
 * How the tools that were here first get to Google: `api` is its ordinary APIs,
 * and `servers` its own servers for agents, which Google wants agents to use
 * from February 1, 2027. This is the only place to change that. The newer tools
 * always go through the servers.
 *
 * Mike decided that it stays `api` until Google refuses these calls: see
 * docs/decisions.md, December 25, 2026. With `servers`, whatever only the APIs
 * can do disappears: see `defineGoogleTool`.
 */
export const WAY = "api" as "api" | "servers";
