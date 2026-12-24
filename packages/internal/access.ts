import type { Connector } from "./connector";
import type { Service } from "./key-store/key-store";
import type { Tool } from "./tool";

/**
 * What an agent may do with a connector. `off` is nothing. `read` only looks.
 * `ask` may look, and the owner approves every change. `allow` is everything.
 * Whatever the level, the owner approves each call of a tool that always asks.
 */
export type Level = "off" | "read" | "ask" | "allow";

/**
 * An agent's levels are saved under it. A new one is off for every agent that's
 * already in. Google alone has several, because an agent that plans a day has
 * no need for the mail.
 */
export type PartId =
  | Exclude<Service, "google">
  | "google/gmail"
  | "google/calendar"
  | "google/drive";

/** Tools that get their level together: all of a connector's, or one of Google's three. */
export interface Part {
  readonly id: PartId;
  readonly label: string;
  /** What a new agent may do with it. */
  readonly startsWith: Level;
  readonly tools: readonly Tool[];
}

/** What gets a level of its own: the connector, or for Google, each of its three. */
export const partsOf = ({
  service,
  label,
  access,
  tools,
}: Pick<
  Connector,
  "service" | "label" | "access" | "tools"
>): readonly Part[] => {
  if (typeof access !== "string") return access;
  if (service === "google") throw new Error("Google has three levels.");
  return [{ id: service, label, startsWith: access, tools }];
};
