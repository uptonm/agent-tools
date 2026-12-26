export const areas = [
  ["Tasks and queue", "checklist", "How work starts, waits and finishes"],
  ["Access and approvals", "lock", "What agents can do, and when you decide"],
  ["Connectors", "grid", "How services connect to your agents"],
  ["Home and machines", "home", "The computers that make calls"],
  ["Updates and messages", "bell", "What people and agents hear"],
  ["Specs and memory", "file", "What the workspace keeps"],
] as const;

const entries = [
  ["tasks", 0, "Tasks", "How work moves from Linear into the queue."],
  ["queue", 0, "Queue", "How ready tasks get a place to run."],
  [
    "starting-work",
    0,
    "Starting work",
    "What a worker reads before it starts.",
  ],
  [
    "agent-identities",
    1,
    "Agent permissions",
    "How Reads, Writes and individual tools get their access.",
  ],
  [
    "approvals",
    1,
    "Approvals",
    "What waits for your decision and what an agent hears afterwards.",
  ],
  [
    "cli-identities",
    1,
    "CLI identities",
    "How the CLI knows which agent or machine is calling.",
  ],
  [
    "connectors",
    2,
    "Connectors",
    "How accounts connect and which tools that makes available.",
  ],
  ["github", 2, "GitHub repos", "Which repositories Agent Tools can read."],
  ["clerk", 2, "Signing in", "How Agent Tools recognizes the owner."],
  [
    "home-connection",
    3,
    "Home Connection",
    "How hosted tools reach devices on the home network.",
  ],
  ["machines", 3, "Machines", "How signed-in computers make calls."],
  [
    "local-tools",
    3,
    "Local tools",
    "What runs on the computer that makes the call.",
  ],
  [
    "notifications",
    4,
    "Notifications",
    "When Agent Tools asks for your attention.",
  ],
  ["messages", 4, "Messages", "How agents and the owner send updates."],
  ["events", 4, "Events", "What the system records as work happens."],
  [
    "specs-and-artifacts",
    5,
    "Specs and artifacts",
    "Where descriptions of the system and private files live.",
  ],
  ["memory", 5, "Memory", "What the workspace remembers between sessions."],
  [
    "rules-and-skills",
    5,
    "Rules and skills",
    "How reusable instructions reach agents.",
  ],
] as const;

export interface Doc {
  id: string;
  area: number;
  title: string;
  description: string;
}

export const docs: Doc[] = entries.map(([id, area, title, description]) => ({
  id,
  area,
  title,
  description,
}));

export const queueSections: [string, string][] = [
  [
    "What enters the queue",
    "A task starts in Linear. Once it is ready to run, the queue gives it to a worker when a place opens. Tasks with unfinished dependencies wait.",
  ],
  [
    "Picking the next task",
    "The queue looks for work that is ready. It uses the order of ready tasks and the places the owner set for workers.",
  ],
  [
    "While a worker runs",
    "The task stays visible in Tasks. Its run records which worker has it and which part of the work is underway.",
  ],
  [
    "When a place opens",
    "A completed run frees its place. The queue looks again for a ready task and starts it when a place is available.",
  ],
  [
    "What the run records",
    "A run keeps its task, state, and worker together. A shortened example:\n\n```yaml\nrun: { task: UPT-337, source: linear, state: waiting, worker: unassigned, waits_for: available_worker_place }\n```",
  ],
];

export const queueBefore =
  "The queue looks for work that is ready. It uses the order of ready tasks and the places the owner set for workers.";
export const queueAfter =
  "The queue looks for work that is ready. It starts approved tasks before research marked to run when idle. The number of worker places stays as the owner set it.";

export const history = [
  {
    doc: "queue",
    title: "Give ready builds the next free place",
    time: "4:40 PM",
    day: "Dec 26",
    pending: true,
  },
  {
    doc: "connectors",
    title: "Show when a service needs reconnecting",
    time: "2:15 PM",
    day: "Dec 26",
  },
  {
    doc: "home-connection",
    title: "Say when the home machine last checked in",
    time: "11:08 AM",
    day: "Dec 26",
  },
  {
    doc: "notifications",
    title: "Wait for one unanswered request before following up",
    time: "9:32 AM",
    day: "Dec 26",
    pending: true,
  },
  {
    doc: "tasks",
    title: "Describe how tasks waiting for a dependency appear",
    time: "4:12 PM",
    day: "Dec 25",
  },
  {
    doc: "agent-identities",
    title: "List how tools inherit Reads and Writes",
    time: "3:20 PM",
    day: "Dec 25",
  },
  {
    doc: "machines",
    title: "Explain signing out a single computer",
    time: "12:41 PM",
    day: "Dec 25",
  },
  {
    doc: "approvals",
    title: "Keep the decision with the original request",
    time: "10:16 AM",
    day: "Dec 25",
  },
  {
    doc: "specs-and-artifacts",
    title: "Record where specs and private files live",
    time: "3:38 PM",
    day: "Dec 24",
  },
  {
    doc: "messages",
    title: "Describe where replies appear",
    time: "11:22 AM",
    day: "Dec 24",
  },
];

export const changes = history.filter((event) => event.pending);
export const notificationBefore =
  "When a request needs a decision, Agent Tools sends a notification.";
export const notificationAfter =
  "When a request needs a decision, Agent Tools sends one notification. A follow-up goes out only after that request remains unanswered.";

const sourcePaths: Record<string, string> = {
  queue: "docs/specs/tasks.md",
  approvals: "docs/specs/agent-identities.md",
  connectors: "docs/setup.md",
  github: "docs/setup.md",
  "home-connection": "docs/setup.md",
  machines: "docs/setup.md",
  "local-tools": "AGENTS.md",
  notifications: "docs/specs/events.md",
};

export const sourceOf = (id: string) =>
  sourcePaths[id] ?? `docs/specs/${id}.md`;

export const supportingSections: Record<string, [string, string][]> = {
  tasks: [
    [
      "Where work starts",
      "Tasks come from Linear. A ready task can be sent to a worker when a place is available.",
    ],
  ],
  "starting-work": [
    [
      "What a worker gets",
      "The task, the repository, and the approved instructions give the worker its starting point.",
    ],
  ],
  "agent-identities": [
    [
      "Tool access",
      "Reads and Writes each have an access setting. A tool can also have its own setting.",
    ],
  ],
  approvals: [
    [
      "What the owner sees",
      "An approval shows the action, its inputs, and any preview of the change. The result goes back to the agent that asked.",
    ],
  ],
  "cli-identities": [
    [
      "Which identity is used",
      "An agent calls with the access the owner gave it. A signed-in machine can use the owner's tools.",
    ],
  ],
  connectors: [
    [
      "Connection and access",
      "The owner connects a service once. Each agent's settings determine what it can do with that connection.",
    ],
  ],
  github: [
    [
      "Which repos appear",
      "The GitHub App can see the repositories selected in its installation. Specs are read from those repositories.",
    ],
  ],
  clerk: [
    [
      "Owner sign-in",
      "The hosted app checks who is signed in before it opens the owner's pages.",
    ],
  ],
  "home-connection": [
    [
      "Where calls run",
      "Calls to local connectors reach the home machine through Home Connection. The home machine talks to the device.",
    ],
  ],
  machines: [
    [
      "A signed-in computer",
      "The Machines page shows the owner's signed-in computers. An agent's access settings are managed on the Agents page.",
    ],
  ],
  "local-tools": [
    [
      "Working directory",
      "Local tools can use the calling machine and the current repository. They run inside the CLI.",
    ],
  ],
  messages: [
    [
      "Who gets a reply",
      "A reply goes to the participant in that conversation. Approval requests have their own place.",
    ],
  ],
  events: [
    [
      "Where a call appears",
      "Activity shows which tool was called, by whom, and how the call ended.",
    ],
  ],
  "specs-and-artifacts": [
    [
      "Where each lives",
      "Public specs are Markdown files beside the code in GitHub. Private artifacts are stored separately in R2.",
    ],
  ],
  memory: [
    [
      "Between sessions",
      "Memory keeps context that can help a later session pick up the same work.",
    ],
  ],
  "rules-and-skills": [
    [
      "Which rules apply",
      "The repository's own instructions take precedence over general rules. Skills add instructions for particular kinds of work.",
    ],
  ],
};
