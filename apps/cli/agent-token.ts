/**
 * How an agent's token begins. The hosted app has the same in
 * `sign-ins/token.ts`, and decides by it. Here it's only for what the CLI says.
 */
export const AGENT_TOKEN_START = "ata_";

export const isAgentToken = (token: string) =>
  token.startsWith(AGENT_TOKEN_START);
