import { connectors } from "@agent-tools/catalog";
import {
  type Level,
  type PartId,
  partsOf,
  type Service,
} from "@agent-tools/internal";

function connectorOf(service: Service) {
  const connector = connectors.find((each) => each.service === service);
  if (!connector) throw new Error(`No connector ${service}.`);
  return connector;
}

/** The same level for every part of a service. */
export const levelsOf = (
  service: Service,
  level: Level,
): (readonly [PartId, Level])[] =>
  partsOf(connectorOf(service)).map(({ id }) => [id, level] as const);
