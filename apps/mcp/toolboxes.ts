import { connectors } from "@agent-tools/catalog";
import type { Connector, OwnPart, Tool } from "@agent-tools/internal";
import { messageTools } from "./messages/tools";

/**
 * A part of Agent Tools itself with tools for agents, such as its tasks. It's
 * no connector: it has no keys, nothing to connect and no page under
 * Connectors. Its tools are made with `defineTool` like any other, and get who
 * calls them instead of keys. What they make of that is up to their module.
 */
export interface OwnToolbox {
  /**
   * Its name, which stands where a connector has its service: in lowercase,
   * with dashes. An agent's settings are saved under it, each of its tools'
   * names starts with it, and the CLI takes it as the first word of their
   * commands. It never changes, and it's also in `OwnPart`.
   */
  readonly service: OwnPart;
  readonly label: string;
  /** What it's for, in a few plain words. Agents with many tools find them by it. */
  readonly about: string;
  /** One of the kit's icons, by its name. It stands where a service has its logo. */
  readonly icon: string;
  /**
   * Off in every preset that comes with Agent Tools, and for every agent
   * that's already in, until the owner decides what each preset gives for it.
   */
  readonly access: "off";
  readonly tools: readonly Tool[];
}

/** Whatever has tools: a connector, or a part of Agent Tools itself. */
export type AnyToolbox = Connector | OwnToolbox;

/** As much of one as it takes to decide what an agent may do with it. Google has three rows there, and every other has one. */
export type Toolbox = Pick<
  AnyToolbox,
  "service" | "label" | "access" | "tools"
>;

/** Every connector has a place where its tools run, and nothing else has one. */
export const isOwn = (toolbox: AnyToolbox): toolbox is OwnToolbox =>
  !("runsOn" in toolbox);

/** The parts of Agent Tools itself that have tools. A new one goes here, and nowhere else. */
export const ownToolboxes: readonly OwnToolbox[] = [
  {
    service: "messages",
    label: "Messages",
    about: "Ask the owner to do something or to answer a question",
    icon: "message",
    access: "off",
    tools: messageTools,
  },
];

/** Everything that an agent can be allowed to use. Whatever isn't in this list, none can. */
export const toolboxes: readonly AnyToolbox[] = [
  ...connectors,
  ...ownToolboxes,
];
