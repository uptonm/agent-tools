import type { Connector } from "./connector";
import type { Service } from "./key-store/key-store";
import type { Tool } from "./tool";

/**
 * What an agent may do with a part of an app. `off` is nothing. `read` only
 * looks. `ask` may look, and the owner approves every change. `allow` is
 * everything, except that the owner still approves what always asks.
 */
export type Level = "off" | "read" | "ask" | "allow";

/** An agent's levels are saved under it. A new ID is off for every agent that's already in. */
export type PartId = Service | `${Service}/${string}`;

/** Tools of one app that get their level together. */
export interface Part {
  readonly id: PartId;
  readonly label: string;
  /** What a new agent may do with it. */
  readonly startsWith: Level;
  readonly tools: readonly Tool[];
}

/** An app without parts of its own is one part. */
export const partsOf = ({
  service,
  label,
  access,
  tools,
}: Pick<
  Connector,
  "service" | "label" | "access" | "tools"
>): readonly Part[] =>
  typeof access === "string"
    ? [{ id: service, label, startsWith: access, tools }]
    : access;
