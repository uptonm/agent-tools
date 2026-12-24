import type { Connector } from "@agent-tools/internal";
import { browserSignIn } from "./browser-sign-in";
import { installed } from "./installed";
import { oauth } from "./oauth";
import type { Way } from "./way";

const WAYS = { installed, oauth };

/** How a connector's Connect button works. Undefined when it has none. */
export function wayOf({ connection, signIn }: Connector): Way | undefined {
  if (connection) return WAYS[connection.kind];
  return signIn && browserSignIn;
}
