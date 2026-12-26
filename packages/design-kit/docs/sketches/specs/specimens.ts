export const areas = [
  ["Tasks & queue", "checklist"],
  ["Access & approvals", "lock"],
  ["Connectors", "grid"],
  ["Home & machines", "home"],
  ["Notifications & messages", "bell"],
  ["Specs & memory", "file"],
] as const;

const entries = [
  [
    "tasks",
    0,
    "Tasks",
    "Approval, dependencies, and merge states for Linear tasks.",
  ],
  ["queue", 0, "Queue", "Worker slots, dispatch order, and what waits."],
  [
    "starting-work",
    0,
    "Starting work",
    "The repository, approved task text, and handoff a worker receives.",
  ],
  [
    "agent-identities",
    1,
    "Agent permissions",
    "How Reads, Writes, and tool overrides combine.",
  ],
  [
    "approvals",
    1,
    "Approvals",
    "What an agent must ask for and what it learns from your answer.",
  ],
  [
    "cli-identities",
    1,
    "CLI identities",
    "Which identity the CLI uses and where credentials are read.",
  ],
  [
    "connectors",
    2,
    "Connectors",
    "Linking accounts, scopes, token refresh, and disconnection.",
  ],
  [
    "github",
    2,
    "GitHub repos",
    "How the GitHub App gets repository and branch access.",
  ],
  [
    "clerk",
    2,
    "Signing in",
    "Owner sign-in, the hosted session, and account boundaries.",
  ],
  [
    "home-connection",
    3,
    "Home Connection",
    "Tunneled calls from the hosted app to your home machine.",
  ],
  [
    "machines",
    3,
    "Machines",
    "Listing, signing in, and revoking individual computers.",
  ],
  [
    "local-tools",
    3,
    "Local tools",
    "Tools that run locally and use the calling directory.",
  ],
  [
    "notifications",
    4,
    "Notifications",
    "Which requests notify the owner and when reminders repeat.",
  ],
  [
    "messages",
    4,
    "Messages",
    "Thread delivery, replies, and how sender names are shown.",
  ],
  [
    "events",
    4,
    "Events",
    "Which operations appear in Activity and which fields are kept.",
  ],
  [
    "specs-and-artifacts",
    5,
    "Specs and artifacts",
    "Public specs on main and private artifacts in R2.",
  ],
  [
    "memory",
    5,
    "Memory",
    "Context retained across sessions and how it is recalled.",
  ],
  [
    "rules-and-skills",
    5,
    "Rules and skills",
    "Repository instructions, shared rules, and task-specific skills.",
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
    "What can run",
    "A task needs three things before the queue can hand it to a worker:\n\n- An approved issue in a project linked to a repo.\n- Every dependency finished.\n- A free worker place.",
  ],
  [
    "Picking the next task",
    "The queue takes ready tasks in order. The owner sets how many workers can run.",
  ],
  [
    "How run states use a place",
    "| Run state | Worker place | What happens next |\n| --- | --- | --- |\n| `Waiting` | Free | Check dependencies and available places. |\n| `Running` | Held | The worker reports its result. |\n| `Needs a decision` | Released | Wait for the owner's answer before continuing. |\n| `Waiting for review` | Released | Wait for the second reader or merge. |",
  ],
  [
    "When a place opens",
    "When a run ends, the queue looks for the next ready task.",
  ],
  [
    "What the run records",
    "The run keeps its issue and worker identity together. Example state while a task waits:\n\n```yaml\nrun: { task: UPT-337, source: linear, state: waiting, worker: unassigned, waits_for: available_worker_place }\n```",
  ],
];

export type Provider = "Codex" | "Claude Code" | "Grok Build";

export interface Proposal {
  doc: string;
  title: string;
  author: string;
  provider: Provider;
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
    provider: "Codex",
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
    provider: "Claude Code",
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
  provider?: Provider;
  title: string;
  pr?: number;
}

const revisions: Record<string, Revision[]> = {
  queue: [
    {
      date: "Dec 25",
      author: "Queue worker",
      provider: "Codex",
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
      author: "Akira",
      provider: "Claude Code",
      title: "Merge after a second reader signs off",
      pr: 80,
    },
  ],
  tasks: [
    {
      date: "Dec 26",
      author: "Mike",
      title: "Finish a small task in half the time",
      pr: 87,
    },
  ],
  "starting-work": [
    {
      date: "Dec 23",
      author: "Akira",
      provider: "Claude Code",
      title: "Record the task text passed to workers",
    },
  ],
  "agent-identities": [
    {
      date: "Dec 23",
      author: "Boris",
      provider: "Grok Build",
      title: "Give every tool its own access setting",
      pr: 76,
    },
  ],
  approvals: [
    {
      date: "Dec 25",
      author: "Akira",
      provider: "Claude Code",
      title: "Include the exact action in the approval",
    },
  ],
  "cli-identities": [
    {
      date: "Dec 21",
      author: "Mike",
      title: "Describe the connection used by the CLI",
    },
  ],
  connectors: [
    {
      date: "Dec 25",
      author: "Connector worker",
      provider: "Codex",
      title: "Pick the GitHub repos the app can see",
      pr: 92,
    },
  ],
  github: [
    {
      date: "Dec 25",
      author: "Mike",
      title: "Read repos from the GitHub App installation",
      pr: 92,
    },
  ],
  clerk: [
    {
      date: "Dec 20",
      author: "Akira",
      provider: "Claude Code",
      title: "Record which account can sign in",
    },
  ],
  "home-connection": [
    {
      date: "Dec 22",
      author: "Boris",
      provider: "Grok Build",
      title: "Describe where local calls run",
    },
  ],
  machines: [
    {
      date: "Dec 26",
      author: "Mike",
      title: "Give an agent its own machine sign-in",
      pr: 95,
    },
  ],
  "local-tools": [
    {
      date: "Dec 19",
      author: "Queue worker",
      provider: "Codex",
      title: "Describe the caller's working directory",
    },
  ],
  notifications: [
    {
      date: "Dec 24",
      author: "Akira",
      provider: "Claude Code",
      title: "Record when a worker needs the owner",
      pr: 78,
    },
  ],
  messages: [
    {
      date: "Dec 25",
      author: "Mike",
      title: "Show which thread a reply belongs to",
    },
  ],
  events: [
    {
      date: "Dec 22",
      author: "Connector worker",
      provider: "Codex",
      title: "Record the result of each tool call",
    },
  ],
  "specs-and-artifacts": [
    {
      date: "Dec 25",
      author: "Mike",
      title: "Keep specs beside the code and artifacts private",
    },
  ],
  memory: [
    {
      date: "Dec 18",
      author: "Boris",
      provider: "Grok Build",
      title: "Say what can carry between sessions",
    },
  ],
  "rules-and-skills": [
    {
      date: "Dec 24",
      author: "Mike",
      title: "Use repository rules before shared ones",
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
  const history = revisions[doc.id] ?? [];
  const checkedAt = verified[doc.id] ?? "Dec 24";
  const latest = history[0];
  return { latest, history, checkedAt, stale: !checkedAt.includes("AM") };
}

export const sourceOf = (id: string) => `docs/specs/${id}.md`;

export const publishedFiles = new Set([
  "tasks",
  "starting-work",
  "agent-identities",
  "cli-identities",
  "clerk",
  "messages",
  "events",
  "specs-and-artifacts",
  "memory",
  "rules-and-skills",
]);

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

const extraSections: Record<string, [string, string][]> = {
  tasks: [
    [
      "When work waits",
      "The task shows what it is waiting for, including dependencies and an owner decision.",
    ],
    [
      "After a merge",
      "The queue checks the main branch after the merge and reports the result on the run.",
    ],
  ],
  "starting-work": [
    [
      "Before editing",
      "A worker checks the repository instructions and starts from the assigned branch.",
    ],
  ],
  "agent-identities": [
    [
      "Inherited access",
      "An unset tool takes the setting of its Reads or Writes column.",
    ],
    [
      "When access changes",
      "The setting in force when a tool is called determines whether it runs.",
    ],
    [
      "Reading a write result",
      "A write can report its outcome. Reading the changed data follows the matching Read setting.",
    ],
  ],
  approvals: [
    [
      "What the owner decides",
      "A decision applies to the action and inputs shown on the request.",
    ],
    [
      "What the agent gets",
      "The calling agent can ask for the outcome of its request.",
    ],
  ],
  connectors: [
    [
      "When an account reconnects",
      "Reconnect renews access for the same service. An old connection can have fewer permissions.",
    ],
    [
      "When a token expires",
      "The hosted app refreshes an OAuth token before a tool uses it.",
    ],
  ],
  github: [
    [
      "When the repo list changes",
      "The list follows the repos available to the GitHub App installation.",
    ],
  ],
  "home-connection": [
    [
      "How a request reaches home",
      "The hosted app routes a local tool request through the machine's tunnel.",
    ],
    [
      "When the home machine is offline",
      "Agent Tools reports that the home connection could not be reached.",
    ],
    ["What stays at home", "The machine calls the device on its own network."],
  ],
  machines: [
    [
      "Removing a machine",
      "Revoke a machine's sign-in from Machines when it should stop making calls.",
    ],
  ],
  messages: [
    [
      "Delivery",
      "A new reply is attached to the same conversation and is shown in order.",
    ],
  ],
  events: [
    [
      "What stays out",
      "Secrets and private tool inputs don't appear as raw values in the activity log.",
    ],
  ],
  "specs-and-artifacts": [
    ["What the source says", "Read the spec on the repository's main branch."],
    [
      "When something is proposed",
      "The owner can review a change before it becomes part of the current version.",
    ],
  ],
  "rules-and-skills": [
    [
      "Using a skill",
      "A skill gives instructions for its task and points to any material it needs.",
    ],
  ],
};

export function sectionsOf(doc: Doc): [string, string][] {
  if (doc.id === "queue") return queueSections;
  if (doc.id === "notifications")
    return [
      ["When a notification goes out", proposals[1]?.hunks[0]?.[1] ?? ""],
      [
        "Requests that need attention",
        "An approval or question that needs the owner can produce a notification.",
      ],
      [
        "Where the request opens",
        "The notification opens the request so the owner can read and answer it.",
      ],
    ];
  return [
    ["What this covers", doc.description],
    ...(supportingSections[doc.id] ?? []),
    ...(extraSections[doc.id] ?? []),
  ];
}
