import { connectors } from "@agent-tools/catalog";
import type { Connector, OwnPart, Setting, Tool } from "@agent-tools/internal";
import { specTools, suggestToolOn } from "./repo-texts/tools";
import { taskTools } from "./work/tools";

/** What an agent has a tool on that it can use at all. */
export type AskOrAllow = Exclude<Setting, "off">;

/**
 * The one tool of a part that handles Ask itself. On Ask, a call of any other
 * tool becomes a request, and the owner's yes runs it. This one runs on Ask
 * too. It puts in front of the owner what they have to decide, because that's
 * something else than the call: a change to a text, which waits for as long as
 * they like, next to another agent's for the same paragraph.
 *
 * Nothing else is different for it. Off still refuses, it still needs
 * `confirm`, and no paused agent gets to it.
 */
export interface HandlesAsk {
  /** Its name. It's also in the part's `tools`, as it is on Ask: so whatever only knows that list, such as a call from the CLI, asks the owner. */
  readonly tool: string;
  /**
   * The same tool for one call, by what this agent has it on. `access/may-call.ts`
   * says that, and nothing else does. When nobody knows, it's Ask. On Ask, it
   * may change nothing that the owner hasn't said yes to.
   */
  readonly on: (setting: AskOrAllow) => Tool;
  /** What Allow means for it, for its row: after "On Allow, ". */
  readonly onAllow: string;
}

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
   * What its Reads let an agent see that the owner might not expect, for its
   * row: after "Reads show". Left out when its name says it all.
   */
  readonly readsShow?: string;
  /** Left out for a part whose tools all wait for the owner's yes on Ask, like a connector's. */
  readonly handlesAsk?: HandlesAsk;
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

/** Undefined for every tool that becomes a request on Ask: all of a connector's, whatever it says about itself, and all but the named one of a part. */
export const handlesAsk = (
  toolbox: AnyToolbox,
  { name }: Pick<Tool, "name">,
): HandlesAsk | undefined => {
  const own = isOwn(toolbox) ? toolbox.handlesAsk : undefined;
  return own?.tool === name ? own : undefined;
};

/** What a part gives for its place in the list. Everything else is the same for all of them. */
interface OwnEntry extends Omit<OwnToolbox, "access" | "tools"> {
  /**
   * Its tools, behind a function. A part's tools may import what imports this
   * list, such as `db/agents.ts`, and then they aren't there yet while this
   * file loads. So nothing here reads them before somebody asks.
   */
  readonly tools: () => readonly Tool[];
}

/** Makes a toolbox of an entry. Its tools are looked up each time they're asked for. */
const ownToolbox = ({ tools, ...entry }: OwnEntry): OwnToolbox => ({
  ...entry,
  access: "off",
  get tools() {
    return tools();
  },
});

/** The parts of Agent Tools itself that have tools. A new one goes here, and nowhere else. */
const entries: readonly OwnEntry[] = [
  {
    service: "tasks",
    label: "Tasks",
    about:
      "work that is ready for an agent to take, kept in the owner's Linear",
    icon: "checklist",
    readsShow: "what's ready in your Linear, also while Linear is off",
    tools: () => taskTools,
  },
  {
    service: "specs",
    label: "Specs",
    about: "what should be true of the owner's systems, and what they approved",
    icon: "file",
    readsShow: "the specs you approved in every repo, also while GitHub is off",
    handlesAsk: {
      tool: "specs_suggest_change",
      on: (setting) =>
        setting === "allow" ? suggestToolOn.allow : suggestToolOn.ask,
      onAllow:
        "its changes count as approved by you, and every agent builds by them. It still asks you when somebody else changed that spec in the repo, and for a change that you said no to or put back",
    },
    tools: () => specTools,
  },
];

export const ownToolboxes: readonly OwnToolbox[] = entries.map(ownToolbox);

/** Everything that an agent can be allowed to use. Whatever isn't in this list, none can. */
export const toolboxes: readonly AnyToolbox[] = [
  ...connectors,
  ...ownToolboxes,
];
