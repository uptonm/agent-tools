import type { Connector } from "@agent-tools/internal";
import { checkConnector } from "../../../calls/check-connector";
import { factsOf } from "./answer";
import { pathOf } from "./draft";
import { noticePath } from "./notice";

/** The connector's page after a sign-in: what the service found, or else what's wrong, which that page says itself. */
export async function nowConnectedPath(
  userId: string,
  connector: Connector,
): Promise<string> {
  const { service, label } = connector;
  const checked = await checkConnector(connector, userId);
  return noticePath(
    userId,
    pathOf(service),
    checked.ok
      ? { text: `${label} is connected`, facts: factsOf(checked.output) }
      : { text: `You’re signed in to ${label}.`, tone: "info" },
  );
}
