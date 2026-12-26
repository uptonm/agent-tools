export const areas = [
  ["Tasks & queue", "checklist"],
  ["Access & approvals", "lock"],
  ["Connectors", "grid"],
  ["Home & machines", "home"],
  ["Notifications & messages", "bell"],
  ["Specs & memory", "file"],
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
    "The queue takes ready tasks in order. The owner sets how many workers can run.",
  ],
  [
    "While a worker runs",
    "The task stays visible in Tasks. Its run records which worker has it and which part of the work is underway.",
  ],
  [
    "When a place opens",
    "When a run ends, the queue looks for the next ready task.",
  ],
  [
    "What the run records",
    "A run keeps its task, state, and worker together. A shortened example:\n\n```yaml\nrun: { task: UPT-337, source: linear, state: waiting, worker: unassigned, waits_for: available_worker_place }\n```",
  ],
];

export interface Proposal {
  doc: string;
  title: string;
  author: string;
  task: number;
  time: string;
  why: string;
  risk: string;
  recommendation: string;
  hunks: [section: string, before: string, after: string][];
}

export const proposals: Proposal[] = [
  {
    doc: "queue",
    title: "Give ready builds priority over idle research",
    author: "Queue worker",
    task: 345,
    time: "Today, 12:16 AM",
    why: "Research marked for idle time can currently take the place a ready build needs.",
    risk: "Idle research may wait longer while builds keep arriving.",
    recommendation:
      "Accept if builds should take the next free worker. Send it back if idle research should eventually get a turn.",
    hunks: [
      [
        "Picking the next task",
        queueSections[1]?.[1] ?? "",
        "The queue takes ready builds before research marked to run when idle. The owner sets how many workers can run.",
      ],
      [
        "When a place opens",
        queueSections[3]?.[1] ?? "",
        "When a run ends, the queue checks for a ready build first.\n\nIf no build is ready, the next waiting research task can take the place.",
      ],
    ],
  },
  {
    doc: "notifications",
    title: "Wait for an unanswered request before notifying again",
    author: "Notifications worker",
    task: 358,
    time: "Dec 25, 11:48 PM",
    why: "Repeated alerts for a request can distract from the decision itself.",
    risk: "A missed first notification could delay a response.",
    recommendation:
      "Accept if one reminder is enough. Send it back if urgent requests need a separate rule.",
    hunks: [
      [
        "When a notification goes out",
        "When a request needs a decision, Agent Tools sends a notification.",
        "Agent Tools sends one notification when a request needs a decision. It follows up only if the same request is still unanswered.",
      ],
    ],
  },
];

export function statsOf(proposal: Proposal) {
  return proposal.hunks.reduce(
    ({ added, removed }, [, before, after]) => ({
      added: added + after.split("\n").filter(Boolean).length,
      removed: removed + before.split("\n").filter(Boolean).length,
    }),
    { added: 0, removed: 0 },
  );
}

interface Revision {
  date: string;
  author: string;
  title: string;
  pr?: number;
}

const revisions: Record<string, Revision[]> = {
  queue: [
    {
      date: "Dec 25",
      author: "Mike",
      title: "Describe when a worker gets a free place",
      pr: 87,
    },
    {
      date: "Dec 24",
      author: "Mike",
      title: "Start a plan from one press",
      pr: 83,
    },
    {
      date: "Dec 23",
      author: "Mike",
      title: "Merge after a second reader signs off",
      pr: 80,
    },
  ],
  tasks: [
    {
      date: "Dec 25",
      author: "Mike",
      title: "Finish a small task in half the time",
      pr: 87,
    },
  ],
  "agent-identities": [
    {
      date: "Dec 23",
      author: "Mike",
      title: "Give every tool its own access setting",
      pr: 76,
    },
  ],
  connectors: [
    {
      date: "Dec 25",
      author: "Mike",
      title: "Pick the GitHub repos the app can see",
      pr: 92,
    },
  ],
  machines: [
    {
      date: "Dec 25",
      author: "Mike",
      title: "Give an agent its own machine sign-in",
      pr: 95,
    },
  ],
  notifications: [
    {
      date: "Dec 24",
      author: "Mike",
      title: "Record when a worker needs the owner",
      pr: 78,
    },
  ],
};

const verified: Record<string, string> = {
  queue: "12:24 AM",
  tasks: "12:24 AM",
  "starting-work": "12:24 AM",
  "agent-identities": "12:23 AM",
  approvals: "12:23 AM",
  "cli-identities": "12:23 AM",
  connectors: "12:21 AM",
  github: "12:21 AM",
  clerk: "12:21 AM",
  "home-connection": "Dec 24",
  machines: "12:20 AM",
  "local-tools": "12:20 AM",
  notifications: "12:19 AM",
  messages: "12:19 AM",
  events: "12:19 AM",
  "specs-and-artifacts": "12:18 AM",
  memory: "Dec 24",
  "rules-and-skills": "12:18 AM",
};

export function snapshotOf(doc: Doc) {
  const history = revisions[doc.id] ?? [
    {
      date: doc.area < 3 ? "Dec 24" : "Dec 23",
      author: doc.area === 5 ? "Docs worker" : "Mike",
      title: `Update ${doc.title.toLowerCase()} reference`,
    },
  ];
  const checkedAt = verified[doc.id] ?? "Dec 24";
  const latest = history[0];
  return { latest, history, checkedAt, stale: !checkedAt.includes("AM") };
}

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

export function sectionsOf(doc: Doc): [string, string][] {
  if (doc.id === "queue") return queueSections;
  if (doc.id === "notifications")
    return [
      ["When a notification goes out", proposals[1]?.hunks[0]?.[1] ?? ""],
    ];
  return [
    ["What this covers", doc.description],
    ...(supportingSections[doc.id] ?? []),
  ];
}
