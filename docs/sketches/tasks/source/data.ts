/**
 * Made-up tasks in the shape and size of the real thing: 11 projects, 320
 * issues, most of them done, and one epic with 15. Nothing here is read from
 * Linear, and no name in it is secret.
 */

/** Where a task that's under way is: builds, is reviewed, checks run, is merged. */
export const STEPS = [
  "Builds",
  "Is reviewed",
  "Checks run",
  "Is merged",
] as const;

export const MODELS = [
  { name: "Claude Opus 5.6", by: "Claude" },
  { name: "Claude Sonnet 5.6", by: "Claude" },
  { name: "GPT-6.2 Sol", by: "Codex" },
] as const;

export const DEFAULT_MODEL = MODELS[0].name;
export const REVIEWER = MODELS[2].name;

export type Standing =
  /** Nobody said yes to it yet. It can be delegated. */
  | { is: "open" }
  | { is: "idea" }
  | { is: "done" }
  /** Delegated, and waits for a free place. */
  | { is: "line"; place: number }
  /** Delegated, and waits for the tasks in `after`. */
  | { is: "waits" }
  | { is: "works"; step: 0 | 1 | 2 | 3; model: string; since: string }
  /** Only the owner can move it on. */
  | { is: "you"; words: string; press: string; more?: string };

export interface Task {
  id: string;
  title: string;
  standing: Standing;
  /** The tasks that block it. */
  after?: string[];
  priority?: 0 | 1 | 2 | 3 | 4;
  /** Started without a press, because its epic or project is on automatic. */
  byItself?: boolean;
  text?: string;
}

export interface Epic extends Task {
  tasks: Task[];
  automatic?: boolean;
  isShut?: boolean;
}

export interface Project {
  name: string;
  repo?: string;
  automatic?: boolean;
  total: number;
  done: number;
  ideas?: number;
  items: (Epic | Task)[];
  isShut?: boolean;
}

export const isEpic = (item: Epic | Task): item is Epic => "tasks" in item;

/** Which moment the page shows. */
export type Moment = "before" | "running";

const open: Standing = { is: "open" };
const idea: Standing = { is: "idea" };
const done: Standing = { is: "done" };
const works = (
  step: 0 | 1 | 2 | 3,
  model: string,
  since: string,
): Standing => ({
  is: "works",
  step,
  model,
  since,
});

export const TEXTS: Record<string, string> = {
  "UPT-344": `The CLI's releases on GitHub have no signature, so nobody can check that a file is ours.

Sign each release in the workflow that publishes it, with GitHub's own attestations and no key of ours.

- "agent-tools upgrade" checks the signature before it replaces itself, and refuses a file without one.
- docs/setup.md says how to check a download by hand:

\`\`\`
gh attestation verify agent-tools-linux-x64 --repo acme/agent-tools --signer-workflow acme/agent-tools/.github/workflows/release.yml
\`\`\`

Done when a release has an attestation, and upgrade refuses a file that somebody changed.`,
  "UPT-305": `Drive has tools for files and folders. Add what people do next to those: read and write comments, list a file's versions and bring one back, and list what's in a shared drive.

Each one is a tool of its own. Bringing a version back is under Writes, with "Replaces the file".

Done when the test from UPT-301 names no call of Drive without a tool or a reason.`,
  "UPT-306":
    "Workers, R2 buckets and Pages projects can be listed today. Add the tools that change them: deploy a Worker, roll one back, empty a bucket.",
  "UPT-307":
    "Threads and pins can be read. Add creating and closing a thread, and removing a reaction.",
  "UPT-308":
    "Add tools for a playlist's cover and its followers, and for moving what plays to another device.",
  "UPT-309":
    "Filters and labels can be made and deleted. Add changing one, and the tools for drafts that are still missing.",
  "UPT-310":
    "Add free and busy for several people at once, and proposing a new time for an invitation.",
  "UPT-311":
    "Scenes and scripts can be run. Add making and changing a helper, and reading a script's last runs.",
  "UPT-312":
    "For each connector, a short list in docs/connectors: the calls that have no tool, each with its reason.",
  "UPT-313":
    "scripts/parity-map.ts still has lists that somebody typed. Take them out once the docs from UPT-312 say the same.",
};

/** The epic with 15 issues, before anybody delegated it and while its swarm runs. */
function everyApi(moment: Moment): Epic {
  const running = moment === "running";
  const all = ["UPT-305", "UPT-306", "UPT-307", "UPT-308", "UPT-309"];
  return {
    id: "UPT-300",
    title: "A tool for everything that a service's API can do",
    standing: running ? works(0, "", "") : open,
    priority: 2,
    tasks: [
      {
        id: "UPT-301",
        title: "A test that names every API call without a tool",
        standing: done,
      },
      {
        id: "UPT-302",
        title: "Linear: cycles, initiatives and project updates",
        standing: done,
      },
      {
        id: "UPT-303",
        title: "GitHub: releases, tags and workflow runs",
        standing: done,
      },
      {
        id: "UPT-304",
        title: "Vercel: logs, domains and environment variables",
        standing: done,
      },
      {
        id: "UPT-305",
        title: "Google Drive: comments, versions and shared drives",
        standing: running ? works(0, DEFAULT_MODEL, "14 min") : open,
      },
      {
        id: "UPT-306",
        title: "Cloudflare: Workers, R2 and Pages",
        standing: running ? works(1, REVIEWER, "6 min") : open,
      },
      {
        id: "UPT-307",
        title: "Discord: threads, pins and reactions",
        standing: running ? works(2, DEFAULT_MODEL, "2 min") : open,
      },
      {
        id: "UPT-308",
        title: "Spotify: playlists, the queue and devices",
        standing: running
          ? {
              is: "you",
              words: "Its worker asks you something",
              more: "“A playlist's cover needs one more permission from Spotify. Ask for it?”",
              press: "Answer",
            }
          : open,
      },
      {
        id: "UPT-309",
        title: "Gmail: filters, labels and drafts",
        standing: running ? { is: "line", place: 1 } : open,
      },
      {
        id: "UPT-310",
        title: "Google Calendar: free and busy, and invitations",
        standing: running ? { is: "line", place: 2 } : open,
      },
      {
        id: "UPT-311",
        title: "Home Assistant: scenes, scripts and helpers",
        standing: running ? { is: "line", place: 3 } : open,
      },
      {
        id: "UPT-312",
        title: "Write down for each connector what has no tool, and why",
        standing: running ? { is: "waits" } : open,
        after: [...all, "UPT-310", "UPT-311"],
      },
      {
        id: "UPT-313",
        title: "Take the hand-written lists out of the parity map",
        standing: running ? { is: "waits" } : open,
        after: ["UPT-312"],
      },
      {
        id: "UPT-314",
        title: "Ask each service once a week what its API has new",
        standing: idea,
      },
      {
        id: "UPT-315",
        title: "Offer a tool as soon as two agents ask for it",
        standing: idea,
      },
    ],
  };
}

/** The epic that a weekly check fills, on automatic. */
const weeklyCheck = (moment: Moment): Epic => ({
  id: "UPT-341",
  title: "What the weekly security check finds",
  standing: works(0, "", ""),
  automatic: true,
  priority: 1,
  tasks: [
    ...[
      "Ask again before a device is linked",
      "Say less when a sign-in fails",
      "Keep a key out of the log of a failed call",
      "Refuse a redirect from a device at home",
      "Update the package that reads archives",
      "End a sign-in when its machine is removed",
      "Count wrong codes for each person",
      "Don't follow a link in an error",
      "Sign the site's own cookies",
      "Limit how long an approval waits",
      "Check the size of a file before reading it",
      "Name the owner of each webhook",
    ].map((title, index) => ({
      id: `UPT-${347 + index}`,
      title,
      standing: done,
      byItself: true,
    })),
    {
      id: "UPT-367",
      title: "Update markdown-it, whose last release fixes a slow pattern",
      standing: works(0, DEFAULT_MODEL, "3 min"),
      byItself: true,
    },
    {
      id: "UPT-368",
      title: "Leave a home device's address out of an error",
      standing: {
        is: "you",
        words: "Read it before it's merged",
        more: "It started by itself, so nobody has read its text yet.",
        press: "Read it",
      },
      byItself: true,
    },
    {
      id: "UPT-369",
      title: "Give the export of the activity log a limit",
      standing: { is: "line", place: 4 },
      byItself: true,
    },
  ].filter(({ id }) => moment === "running" || id !== "UPT-369") as Task[],
});

export function projects(moment: Moment): Project[] {
  return [
    {
      name: "Agent Tools: Security",
      repo: "uptonm/agent-tools",
      ...{ total: 29, done: 22, ideas: 1 },
      items: [
        weeklyCheck(moment),
        {
          id: "UPT-344",
          title: "Sign each release of the CLI",
          standing: open,
          priority: 2,
        },
        {
          id: "UPT-345",
          title: "Say on Machines when a CLI has no signature",
          standing: open,
          after: ["UPT-344"],
        },
        {
          id: "UPT-346",
          title: "Let a second person approve what opens a door",
          standing: idea,
        },
      ],
    },
    {
      name: "Agent Tools: Connectors",
      repo: "uptonm/agent-tools",
      ...{ total: 72, done: 55, ideas: 4 },
      items: [
        everyApi(moment),
        {
          id: "UPT-322",
          title: "A connector for Clerk",
          standing: idea,
          tasks: [],
          isShut: true,
        } as Epic,
        {
          id: "UPT-331",
          title: "Say which permission is missing when Google refuses a call",
          standing: open,
          priority: 3,
        },
      ],
    },
    {
      name: "Agent Tools: Tasks",
      repo: "uptonm/agent-tools",
      ...{ total: 52, done: 45, ideas: 2, isShut: true },
      items: [],
    },
    {
      name: "Agent Tools: Home Connection",
      repo: "uptonm/agent-tools",
      ...{ total: 42, done: 37, ideas: 1, isShut: true },
      items: [],
    },
    {
      name: "Agent Tools: Approvals",
      repo: "uptonm/agent-tools",
      ...{ total: 29, done: 27, isShut: true },
      items: [],
    },
    {
      name: "Agent Tools: CLI",
      repo: "uptonm/agent-tools",
      ...{ total: 25, done: 22, isShut: true },
      items: [],
    },
    {
      name: "Agent Tools: Specs",
      repo: "uptonm/agent-tools",
      ...{ total: 19, done: 18, isShut: true },
      items: [],
    },
    {
      name: "Agent Tools: Design",
      repo: "uptonm/design-kit",
      ...{ total: 19, done: 14, ideas: 3, isShut: true },
      items: [],
    },
    {
      name: "Home: Backups",
      repo: "uptonm/basement",
      ...{ total: 12, done: 9, isShut: true },
      items: [],
    },
    {
      name: "Home: Network",
      ...{ total: 9, done: 5, ideas: 3, isShut: true },
      items: [],
    },
    {
      name: "Agent Tools: Machines",
      repo: "uptonm/agent-tools",
      ...{ total: 12, done: 12, isShut: true },
      items: [],
    },
  ];
}

/** Every task of the page in one list, epics' tasks included. */
export const tasksOf = (all: Project[]): Task[] =>
  all.flatMap(({ items }) =>
    items.flatMap((item) => (isEpic(item) ? item.tasks : [item])),
  );

export const findTask = (all: Project[], id: string) =>
  tasksOf(all).find((task) => task.id === id);

/** What's under way, in the order of its step. */
export const underWay = (all: Project[]) =>
  tasksOf(all).filter(({ standing }) => standing.is === "works");

export const needsYou = (all: Project[]) =>
  tasksOf(all).filter(({ standing }) => standing.is === "you");

export const inLine = (all: Project[]) =>
  tasksOf(all)
    .filter(({ standing }) => standing.is === "line")
    .toSorted(
      (one, other) =>
        (one.standing.is === "line" ? one.standing.place : 0) -
        (other.standing.is === "line" ? other.standing.place : 0),
    );

export const waiting = (all: Project[]) =>
  tasksOf(all).filter(({ standing }) => standing.is === "waits");

/** A worker has a place while it builds or reads. One that waits for checks or its merge has none. */
export const placesTaken = (all: Project[]) =>
  underWay(all).filter(
    ({ standing }) => standing.is === "works" && standing.step < 2,
  ).length;

export const PLACES = 3;

/** "UPT-305 and 6 more", so a row stays one line. */
export function afterWords(after: readonly string[]): string {
  const [first, ...rest] = after;
  if (!first) return "";
  if (rest.length === 0) return first;
  if (rest.length === 1) return `${first} and ${rest[0]}`;
  return `${first} and ${rest.length} more`;
}

/** The numbers over the list. */
export const COUNTS = { open: 40, ideas: 14, done: 266, all: 320 };

/** What a press on Delegate does to these tasks: a free place, the line, or waiting for what blocks them. */
export function delegate(before: Project[], ids: string[]): Project[] {
  const all = structuredClone(before);
  let free = PLACES - placesTaken(all);
  let place = inLine(all).length;
  for (const task of tasksOf(all)) {
    if (!ids.includes(task.id) || task.standing.is !== "open") continue;
    if (task.after) task.standing = { is: "waits" };
    else if (free-- > 0) {
      task.standing = {
        is: "works",
        step: 0,
        model: DEFAULT_MODEL,
        since: "just now",
      };
    } else task.standing = { is: "line", place: ++place };
  }
  return all;
}
