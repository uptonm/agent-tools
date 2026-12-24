/**
 * How the tools that were here first get to Google: `api` is its ordinary APIs,
 * and `servers` its own servers for agents, which Google wants agents to use
 * from February 1, 2027. This is the only place to change that. The newer tools
 * always go through the servers.
 *
 * To be changed to `servers` once a real read through them has worked. Then
 * whatever only the APIs can do disappears: see `defineGoogleTool`.
 */
export const way: { today: "api" | "servers" } = { today: "api" };
