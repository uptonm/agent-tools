import type { Connector } from "@agent-tools/internal";
import { installed } from "./installed";
import { oauth } from "./oauth";
import type { Way } from "./way";

const WAYS = { installed, oauth };

/** How a connector's Connect button works. Undefined when it has none. */
export function wayOf({ connection }: Connector): Way | undefined {
  return connection && WAYS[connection.kind];
}
