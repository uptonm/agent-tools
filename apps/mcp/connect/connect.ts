import type { Connector } from "@agent-tools/internal";
import { installed } from "./installed";
import { oauth } from "./oauth";
import type { Way } from "./way";

const WAYS = { installed, oauth };

/** How a connector's Connect button works. Undefined when it has none, because the user types something in. */
export function wayOf({ connection }: Connector): Way | undefined {
  if (!connection || connection.kind === "password") return undefined;
  return WAYS[connection.kind];
}
