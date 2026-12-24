/**
 * How the token of an agent's sign-in begins. The CLI makes it, as it makes a
 * machine's. It isn't a machine's beginning, so the version before this one
 * never takes it for the owner's: there it's signed out.
 */
const START = "ata_";

export const isAgentToken = (token: string) => token.startsWith(START);
