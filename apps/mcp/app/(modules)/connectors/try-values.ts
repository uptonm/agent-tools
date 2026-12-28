import type { Connector, Values } from "@agent-tools/internal";
import { checkOnHomeBox } from "../../../home-box/call";
import { attempt } from "../../../server/attempt";
import { isSeparateClerkKey } from "../../../server/settings";

/** Asks the service whether these values work, before any of them is saved. */
export function tryValues(
  userId: string,
  connector: Connector,
  entered: Values,
) {
  const values = Object.fromEntries(
    Object.entries(entered).filter(([, value]) => value),
  );
  return attempt(() =>
    connector.runsOn === "home-box"
      ? checkOnHomeBox(userId, connector, values)
      : connector.status({
          userId,
          ...(connector.service === "clerk" && { isSeparateClerkKey }),
          keys: { read: async () => values },
        }),
  );
}
