import { connectors } from "@agent-tools/catalog";
import {
  type Connector,
  type Level,
  type PartId,
  partsOf,
} from "@agent-tools/internal";
import type { Levels } from "./may-call";

/** From the least to the most. */
const LEVELS: readonly Level[] = ["off", "read", "ask", "allow"];

/** The one that allows the least. A level that this version doesn't know is off. */
export const lowest = (...levels: Level[]): Level =>
  LEVELS[Math.min(...levels.map((level) => LEVELS.indexOf(level)))] ?? "off";

export const levelsFrom = (named: Partial<Record<PartId, Level>>): Levels =>
  new Map(Object.entries(named) as [PartId, Level][]);

/** One for everything that has a level in this version. What `levels` doesn't name is off. */
export const fillIn = (levels: Levels): Levels =>
  new Map(
    connectors
      .flatMap(partsOf)
      .map(({ id }) => [id, lowest(levels.get(id) ?? "off")]),
  );

/**
 * What a new agent may do, also with connectors that aren't set up yet. It
 * can't use those before they are.
 */
export const defaultLevels = (): Levels =>
  new Map(
    connectors.flatMap(partsOf).map(({ id, startsWith }) => [id, startsWith]),
  );

/**
 * One level for a whole connector, for the version of this app that knows no
 * parts and no tool that always asks. After a rollback, an agent may do the
 * same or less, and never more.
 */
export function levelWithoutParts(connector: Connector, levels: Levels): Level {
  const level = lowest(
    ...partsOf(connector).map(({ id }) => levels.get(id) ?? "off"),
  );
  const canSkipAsking =
    level === "allow" && connector.tools.some(({ alwaysAsks }) => alwaysAsks);
  return canSkipAsking ? "ask" : level;
}
