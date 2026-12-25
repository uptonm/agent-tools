import { ToolError } from "@agent-tools/internal";

/**
 * Where T3 Code is. The user types it in, and the hosted app itself sends
 * requests there. So it has to be a name on the internet: nothing that could
 * be this server, a machine next to it or somebody's home network.
 */

const INSIDE = /\.(localhost|local|internal)$/;
/** What T3 Code itself copies ends in `/mcp`. */
const PATHS = ["/", "/mcp", "/mcp/"];

function isPublicName(host: string): boolean {
  // A browser's rules turn every way to write an IPv4 address into this one.
  const isNumbers = /^[\d.]+$/.test(host) || host.startsWith("[");
  return (
    host.includes(".") &&
    !host.endsWith(".") &&
    !isNumbers &&
    !INSIDE.test(host)
  );
}

/** `https://name.example.com`, for the address that the user typed in. */
export function originOf(address: string): string {
  const url = URL.parse(address);
  if (
    url?.protocol === "https:" &&
    url.port === "" &&
    url.username + url.password === "" &&
    // An empty query or fragment only shows in the text.
    !/[?#]/.test(address) &&
    PATHS.includes(url.pathname) &&
    isPublicName(url.hostname)
  ) {
    return url.origin;
  }
  throw new ToolError(
    "invalid_input",
    "This isn't an address that T3 Code can have for Agent Tools. It starts with https:// and ends in /mcp. Copy it from T3 Code, with T3 Connect on: Settings, Sharing & access, MCP URL.",
  );
}

/** The only two places that the sign-in's token ever goes to. */
export type TokenPlace = "/mcp" | "/oauth/mcp/revoke";

export const tokenAddress = (address: string, place: TokenPlace): string =>
  `${originOf(address)}${place}`;
