/**
 * How the token of an agent's sign-in begins. The CLI makes it, as it makes a
 * machine's. Here, a token is only ever looked up as what its beginning says.
 *
 * The version before this one looks at the beginning only at MCP, where an
 * agent's token then goes to Clerk, which knows none. Everywhere else it looks
 * any token up among the machines. An agent's is signed out there because its
 * hash is in no row of `machines`, and nothing may ever put it there: so an
 * agent asks at an address and with a status that this version alone answers.
 */
const START = "ata_";

export const isAgentToken = (token: string) => token.startsWith(START);
