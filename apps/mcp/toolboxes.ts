import { connectors } from "@agent-tools/catalog";
import type { Connector, OwnPart, Tool } from "@agent-tools/internal";
import { activityAnswer, activityTools } from "./activity/tools";
import { listTools } from "./agent-tools/catalog";
import { pauseTools } from "./agent-tools/pause";
import { updateProfile } from "./agent-tools/profile";
import { requestAccess } from "./agent-tools/request";
import { agentsAnswer, agentTools } from "./agent-tools/roster";
import { artifactAnswer, artifactTools } from "./artifacts/tools";
import { updateSettings } from "./connectors/settings";
import { connectorsAnswer, connectorTools } from "./connectors/tools";
import { homeConnectionTools, readHomeConnection } from "./home-box/tools";
import { approvalAnswer, approvalTools } from "./inbox/tools";
import { machineToolboxes } from "./machine-permissions";
import {
  machineReads,
  machinesAnswer,
  showsMachineRead,
} from "./machines/read";
import { machineTools } from "./machines/tools";
import { messageTools } from "./messages/tools";
import { updateNotifications } from "./notify/preferences";
import { notificationsAnswer, notificationTools } from "./notify/tools";
import { taskCommentsAnswer } from "./queue/comments";
import { queueAnswer, queueGet, queueList } from "./queue/read";
import { DISPATCH, LIST_COMMENTS } from "./queue/tool-names";
import {
  dispatchAnswer,
  dispatchTools,
  isTaskCatalogRead,
  queueTools,
  taskCatalogAnswer,
  taskTools,
} from "./queue/tools";
import { specTools } from "./repo-texts/tools";
import { rulesTools } from "./rules/tools";
import { usageAnswer, usageTools } from "./usage/tools";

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
  /**
   * The same for its Writes, after "Writes change": what they change outside
   * Agent Tools, whatever that service's own row says.
   */
  readonly writesChange?: string;
  /**
   * Off in every preset that comes with Agent Tools, and for every agent
   * that's already in, until the owner decides what each preset gives for it.
   */
  readonly access: "off";
  /**
   * For a part whose Reads hand out words that the owner has approved nowhere.
   * On Ask, they see the whole answer before their yes, and the agent gets
   * exactly that one: nothing is looked up again. Before that yes, the agent
   * only hears that it waits, also when this fails. This makes it, of the name
   * and the input of a tool. `request` is the one that asks, once it's saved.
   */
  readonly showsAnswerFor?: (tool: string) => boolean;
  readonly answerToShow?: (
    tool: string,
    input: unknown,
    about: {
      readonly userId: string;
      readonly agentId: string | undefined;
      readonly request: string | undefined;
      readonly onMachine?: true;
      readonly depth: number;
    },
  ) => Promise<unknown>;
  readonly tools: readonly Tool[];
}

/** Whatever has tools: a connector, or a part of Agent Tools itself. */
export type AnyToolbox = Connector | OwnToolbox;

/** As much of one as it takes to decide what an agent may do with it. Google has three rows there, and every other has one. */
export type Toolbox = Pick<
  AnyToolbox,
  "service" | "label" | "access" | "tools"
> & { readonly apiTools?: readonly Tool[] };

/** Every connector has a place where its tools run, and nothing else has one. */
export const isOwn = (toolbox: AnyToolbox): toolbox is OwnToolbox =>
  !("runsOn" in toolbox);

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
    service: "activity",
    label: "Activity",
    about: "Read the call ledger, outcomes, latency and approval links",
    icon: "activity",
    readsShow:
      "call metadata for all your agents and machines, including tools that are off for this agent",
    answerToShow: (...call) => activityAnswer(...call),
    tools: () => activityTools,
  },
  {
    service: "agents",
    label: "Agents",
    about:
      "Read agent sign-ins, workers and permissions or request a pause or resume",
    icon: "users",
    readsShow:
      "other agents’ names, sign-in states and access, including tools that are off for this agent",
    answerToShow: (...call) => agentsAnswer(...call),
    writesChange: "individual pauses for other agents after your approval",
    tools: () => [...agentTools, ...pauseTools],
  },
  {
    service: "connectors",
    label: "Connectors",
    about:
      "Check connection health and grants or request a resource or feature switch",
    icon: "plug",
    readsShow:
      "switched-on resource names and grant state, also for connectors that are off for this agent",
    answerToShow: (...call) => connectorsAnswer(...call),
    writesChange: "repo availability and feature switches after your approval",
    tools: () => [...connectorTools, updateSettings],
  },
  {
    service: "artifacts",
    label: "Artifacts",
    about:
      "Read private artifacts, share a version with owner approval, or revoke a link",
    readsShow:
      "private Markdown and HTML artifacts, including files made by other agents",
    answerToShow: (...call) => artifactAnswer(...call),
    icon: "file",
    writesChange:
      "artifact download links and private Cloudflare and Vercel storage setup",
    tools: () => artifactTools,
  },
  {
    service: "approvals",
    label: "Approvals",
    about: "everything that waits for the owner, from every agent and worker",
    icon: "inbox",
    // An exception to what an agent may hear of others: see AGENTS.md.
    readsShow:
      "all that waits for you in full, such as another agent's mail to send, also from what's off here",
    writesChange:
      "answers what waits for you and can run calls or put a tool on Allow",
    answerToShow: (...call) => approvalAnswer(...call),
    tools: () => approvalTools,
  },
  {
    service: "home",
    label: "Home Connection",
    about: "Read tunnel status, local connector health and recent availability",
    icon: "server",
    readsShow:
      "the home machine’s name, tunnel health and local connector availability",
    answerToShow: (_tool, _input, { userId }) => readHomeConnection(userId),
    tools: () => homeConnectionTools,
  },
  {
    service: "notifications",
    label: "Notifications",
    about:
      "Read the notification log or request changes to browser delivery and sound",
    icon: "bell",
    readsShow:
      "notification titles, senders, device names and preferences across your account",
    answerToShow: (...call) => notificationsAnswer(...call),
    writesChange: "delivery and sound after your approval",
    tools: () => [...notificationTools, updateNotifications],
  },
  {
    service: "machines",
    label: "Machines",
    about:
      "Read machine capacity and workers, or cordon and drain for maintenance",
    icon: "laptop",
    writesChange:
      "which machines may start work and whether running threads must checkpoint and stop",
    readsShow:
      "machine names, sign-ins, worker tasks and capacity across the fleet",
    showsAnswerFor: (...call) => showsMachineRead(...call),
    answerToShow: (...call) => machinesAnswer(...call),
    tools: () => [...machineReads, ...machineTools],
  },
  {
    service: "messages",
    label: "Messages",
    about: "Ask the owner to do something or to answer a question",
    icon: "message",
    tools: () => messageTools,
  },
  {
    service: "self",
    label: "Agent profile and access",
    about:
      "Manage your profile, check tool permissions and request ongoing access",
    icon: "user",
    readsShow:
      "every tool, including disabled tools, and which services are connected",
    writesChange:
      "this agent’s profile and, only with your approval, individual permissions",
    tools: () => [listTools, updateProfile, requestAccess],
  },
  {
    service: "queue",
    label: "Queue",
    about:
      "Dispatch order, waiting tasks, worker capacity, model pools and stopping runs",
    icon: "checklist",
    writesChange:
      "dispatch order, task approvals, worker capacity and models, and can stop work without saving it",
    readsShow:
      "worker machine names, task identifiers, dispatch order, wait states and model routing across the queue",
    showsAnswerFor: (tool) => tool === "queue_get" || tool === "queue_list",
    answerToShow: (_tool, input, { userId }) => queueAnswer(userId, input),
    tools: () => [...queueTools, queueGet, queueList, ...dispatchTools],
  },
  {
    service: "tasks",
    label: "Tasks",
    about: "the queue that gives the owner's plans to workers, task by task",
    icon: "checklist",
    readsShow:
      "task and project titles, comments and approved text from Linear, even while Linear is off. Get dispatch also shows unapproved task text",
    writesChange:
      "approvals, Linear projects, tasks, comments and active runs. Build now approves unapproved work on your behalf",
    showsAnswerFor: (tool) =>
      tool === LIST_COMMENTS || tool === DISPATCH || isTaskCatalogRead(tool),
    answerToShow: (...call) =>
      call[0] === DISPATCH
        ? dispatchAnswer(...call)
        : call[0] === LIST_COMMENTS
          ? taskCommentsAnswer(...call)
          : taskCatalogAnswer(...call),
    tools: () => taskTools,
  },
  {
    service: "specs",
    label: "Specs",
    about: "what should be true of the owner's systems, and what they approved",
    icon: "file",
    readsShow: "the specs you approved in every repo, also while GitHub is off",
    writesChange: "GitHub by opening a draft pull request after your approval",
    tools: () => specTools,
  },
  {
    service: "rules",
    label: "Rules and skills",
    about: "how the owner wants work done: their accepted skills",
    icon: "compass",
    readsShow: "the skills you accepted, in full, also while GitHub is off",
    tools: () => rulesTools,
  },
  {
    service: "usage",
    label: "Usage",
    about: "Read provider plan limits, usage estimates and token breakdowns",
    icon: "activity",
    readsShow:
      "provider limits and estimated costs and usage across your connected T3 Code sources",
    answerToShow: (...call) => usageAnswer(...call),
    tools: () => usageTools,
  },
];

export const ownToolboxes: readonly OwnToolbox[] = entries.map(ownToolbox);

/** Everything that an agent can be allowed to use. Whatever isn't in this list, none can. */
export const toolboxes: readonly AnyToolbox[] = [
  ...connectors.filter(({ tools, api }) => tools.length > 0 || api),
  ...ownToolboxes,
  ...machineToolboxes,
];

export { machineToolboxes };
