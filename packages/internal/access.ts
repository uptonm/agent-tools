import type { Connector } from "./connector";
import type { Service } from "./key-store/key-store";
import type { Tool } from "./tool";

/**
 * What an agent may do with a tool. On `off` it doesn't see it. On `ask`, each
 * call waits for the owner. On `allow` it runs at once, whatever it does.
 */
export type Setting = "off" | "ask" | "allow";

/** A connector's tools in two: those that only look, and all the others. */
export type Column = "reads" | "writes";

export const columnOf = ({ effect }: Pick<Tool, "effect">): Column =>
  effect === "read" ? "reads" : "writes";

/**
 * An agent's columns are saved under it. A new one is off for every agent
 * that's already in. Google alone has several, because an agent that plans a
 * day has no need for the mail.
 */
export type PartId =
  | Exclude<Service, "google">
  | "google/gmail"
  | "google/calendar"
  | "google/drive";

/** Tools with two columns of their own: all of a connector's, or one of Google's three. */
export interface Part {
  readonly id: PartId;
  readonly label: string;
  /** What Writes are set to in the preset Standard. Reads are on Allow, unless this is off. */
  readonly startsWith: Setting;
  readonly tools: readonly Tool[];
  /** The names of tools that a preset sets to Ask by themselves, when it has Writes on Allow. */
  readonly startOnAsk?: readonly string[];
}

/** What has its own two columns: the connector, or for Google, each of its three. */
export const partsOf = ({
  service,
  label,
  access,
  tools,
  startOnAsk = [],
}: Pick<
  Connector,
  "service" | "label" | "access" | "tools" | "startOnAsk"
>): readonly Part[] => {
  if (typeof access !== "string") return access;
  if (service === "google") throw new Error("Google has three parts.");
  return [{ id: service, label, startsWith: access, tools, startOnAsk }];
};
