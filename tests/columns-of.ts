import { connectors } from "@agent-tools/catalog";
import { partsOf, type Service, type Setting } from "@agent-tools/internal";
import type { Change, Permissions } from "../apps/mcp/access/permissions";

function connectorOf(service: Service) {
  const connector = connectors.find((each) => each.service === service);
  if (!connector) throw new Error(`No connector ${service}.`);
  return connector;
}

/** The two columns of a service. Google has two for each of its three. */
export const columnsOf = (
  service: Service,
  reads: Setting,
  writes: Setting,
): Change[] =>
  partsOf(connectorOf(service)).flatMap(({ id }): Change[] => [
    { part: id, column: "reads", setting: reads },
    { part: id, column: "writes", setting: writes },
  ]);

/** "allow/ask" for each connector that isn't off, by its Reads and its Writes, and what each tool was set to by itself. */
export const inShort = ({
  columns,
  tools,
}: Permissions): Record<string, string> =>
  Object.fromEntries([
    ...[...columns]
      .map(([id, { reads, writes }]) => [id, `${reads}/${writes}`])
      .filter(([, both]) => both !== "off/off"),
    ...tools,
  ]);
