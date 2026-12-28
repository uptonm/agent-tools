import {
  type Connector,
  type Pickable,
  type Picks,
  ToolError,
} from "@agent-tools/internal";
import { readConnection } from "../db/connections";
import { listPicks, type Pick } from "../db/picks";
import { switchOff, switchOn } from "../db/switch-picks";
import { serverAppOf } from "./saved";

// What the tools get to at a service, out of all that the server's app sees
// there. The owner presses on the page or approves one exact switch.

/** Undefined for a service where the tools get to all of it. */
export const picksOf = ({ connection }: Connector): Picks | undefined =>
  connection?.kind === "installed" ? connection.picks : undefined;

function needPicks(connector: Connector): Picks {
  const picks = picksOf(connector);
  if (picks) return picks;
  throw new Error(`${connector.label} has nothing to switch on.`);
}

/** All that the app sees at the service, asked anew. */
export async function listPickable(
  userId: string,
  connector: Connector,
): Promise<readonly Pickable[]> {
  const picks = needPicks(connector);
  const { service, label } = connector;
  const connection = await readConnection(userId, service);
  if (!connection) {
    throw new ToolError("missing_key", `${label} isn't connected any more.`);
  }
  return picks.list(serverAppOf(connector), connection);
}

/** What's on, with the names from when it was switched on. */
export const listOn = (userId: string, { service }: Connector) =>
  listPicks(userId, service);

/** The service has to show it, so an ID that somebody made up switches nothing on. */
export async function turnOn(
  userId: string,
  connector: Connector,
  id: string,
  expected?: { name: string; connectedAt: Date },
): Promise<void> {
  const { noun, most } = needPicks(connector);
  const { service, label } = connector;
  const all = await listPickable(userId, connector);
  const found: Pick | undefined = all.find((each) => each.id === id);
  if (!found || (expected && found.name !== expected.name)) {
    throw new ToolError(
      "not_found",
      `${label} doesn't show that ${noun} to Agent Tools any more.`,
    );
  }
  const became = await switchOn(
    userId,
    service,
    found,
    most,
    expected?.connectedAt,
  );
  if (became === "full") {
    throw new ToolError(
      "invalid_input",
      `${label} takes no more than ${most} ${noun}s. Turn another one off first.`,
    );
  }
  if (became === "gone") {
    throw new ToolError("missing_key", `${label} isn't connected any more.`);
  }
}

/** Always works, also for one that the service doesn't show any more. */
export const turnOff = (
  userId: string,
  { service }: Connector,
  id: string,
): Promise<void> => switchOff(userId, service, id);
