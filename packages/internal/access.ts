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
 * The parts of Agent Tools itself that have tools for agents, such as its
 * tasks. None is a service: it has no keys and nothing to connect. The hosted app
 * keeps their permissions in its `toolboxes.ts`, including those that run in the CLI.
 */
export type OwnPart =
  | "activity"
  | "agents"
  | "approvals"
  | "artifacts"
  | "connectors"
  | "graphite"
  | "home"
  | "machines"
  | "messages"
  | "notifications"
  | "queue"
  | "rules"
  | "self"
  | "specs"
  | "tasks"
  | "tts"
  | "usage";

/**
 * An agent's columns are saved under it. A new one is off for every agent
 * that's already in. Google alone has several, because an agent that plans a
 * day has no need for the mail.
 */
export type PartId =
  | Exclude<Service, "google">
  | "google/gmail"
  | "google/calendar"
  | "google/drive"
  | OwnPart;

/** Tools with two columns of their own: all of a connector's, or one of Google's three. */
export interface Part {
  readonly id: PartId;
  readonly label: string;
  /** What Writes are set to in the preset Standard. Reads are on Allow, unless this is off. */
  readonly startsWith: Setting;
  readonly tools: readonly Tool[];
  /** The names of tools that are custom in a preset, on Ask, when it has Writes on Allow. */
  readonly startOnAsk?: readonly string[];
}

/** What has its own two columns: the connector, or for Google, each of its three. A part of Agent Tools itself is one. */
export const partsOf = ({
  service,
  label,
  access,
  tools,
  startOnAsk = [],
}: Pick<Connector, "label" | "access" | "tools" | "startOnAsk"> & {
  readonly service: Service | OwnPart;
}): readonly Part[] => {
  if (typeof access !== "string") return access;
  if (service === "google") throw new Error("Google has three parts.");
  return [{ id: service, label, startsWith: access, tools, startOnAsk }];
};
