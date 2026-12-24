/** What the fake Linear knows. Ids look like Linear's, and names clash where a test needs it. */
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const day = 24 * 60 * 60 * 1000;
const inDays = (days: number) => new Date(Date.now() + days * day).toJSON();

export const teams = [
  { id: id(1), key: "ENG", name: "Engineering" },
  { id: id(2), key: "OPS", name: "Operations" },
  { id: id(3), key: "OPX", name: "operations" },
] as const;
const [eng, ops] = teams;

const state = (
  n: number,
  team: { id: string },
  name: string,
  type: string,
) => ({
  id: id(n),
  name,
  type,
  team,
});

export const states = [
  state(10, eng, "Backlog", "backlog"),
  state(11, eng, "Todo", "unstarted"),
  state(12, eng, "In Progress", "started"),
  state(13, eng, "Done", "completed"),
  state(14, eng, "Duplicate", "duplicate"),
  state(20, ops, "In Progress", "started"),
  state(21, ops, "Review", "started"),
  state(22, ops, "review", "unstarted"),
];

const person = (n: number, name: string, email: string) => ({
  id: id(n),
  name,
  displayName: name.split(" ")[0] ?? name,
  email,
});

export const people = [
  person(30, "Ada Owner", "ada@example.com"),
  person(31, "Sam One", "sam.one@example.com"),
  person(32, "Sam Two", "sam.two@example.com"),
] as const;
export const [me] = people;

export const projectStatuses = [
  { id: id(40), name: "In Progress", type: "started" },
  { id: id(41), name: "In Review", type: "started" },
  { id: id(42), name: "On Hold", type: "paused" },
  { id: id(43), name: "Shipped", type: "completed" },
] as const;

const project = (
  n: number,
  name: string,
  status: (typeof projectStatuses)[number],
  health: string | null,
) => ({
  id: id(n),
  name,
  status,
  health,
  url: `https://linear.app/example/project/${n}`,
  progress: 0.5,
  startDate: null,
  targetDate: null as string | null,
  description: "",
  lead: me,
  teams: { nodes: [eng] },
  projectMilestones: {
    nodes: [
      { id: id(n + 100), name: "Beta", description: null, targetDate: null },
    ],
  },
});

export const projects = [
  project(50, "Launch", projectStatuses[0], "atRisk"),
  project(51, "Archive", projectStatuses[3], "offTrack"),
  project(52, "Twin", projectStatuses[2], "onTrack"),
  project(53, "twin", projectStatuses[2], null),
];

const cycle = (n: number, number: number, from: number, to: number) => ({
  id: id(n),
  number,
  name: null,
  startsAt: inDays(from),
  endsAt: inDays(to),
  progress: 0.25,
  team: eng,
});

export const cycles = [cycle(60, 1, -20, -6), cycle(61, 2, -6, 8)];

interface Link {
  type: string;
  issue: { identifier: string; title: string; state: { type: string } };
}

export interface Comment {
  id: string;
  body: string;
}

let lastNumber = 100;
let lastId = 1000;
export const newId = () => id(++lastId);
export const newNumber = () => ++lastNumber;

const PRIORITY_LABELS = ["No priority", "Urgent", "High", "Medium", "Low"];

export function makeIssue(fields: {
  number: number;
  title: string;
  team?: (typeof teams)[number];
  state?: (typeof states)[number];
  assignee?: (typeof people)[number] | null;
  project?: (typeof projects)[number] | null;
  priority?: number;
  description?: string | null;
  blockers?: Link[];
}) {
  const { number, title, team = eng, priority = 0, blockers = [] } = fields;
  const identifier = `${team.key}-${number}`;
  return {
    id: newId(),
    identifier,
    title,
    team,
    priority,
    get priorityLabel() {
      return PRIORITY_LABELS[this.priority];
    },
    url: `https://linear.app/example/issue/${identifier}`,
    state: fields.state ?? states[0],
    assignee: fields.assignee ?? null,
    project: fields.project ?? null,
    description: fields.description ?? null,
    dueDate: null,
    estimate: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    cycle: null,
    parent: null,
    labels: { nodes: [{ name: "bug" }] },
    relations: { nodes: [] },
    inverseRelations: { nodes: blockers },
    comments: { nodes: [] as Comment[], pageInfo: { hasNextPage: false } },
  };
}
export type Issue = ReturnType<typeof makeIssue>;

const blocker = (identifier: string, type: string): Link => ({
  type: "blocks",
  issue: { identifier, title: `Blocker ${identifier}`, state: { type } },
});

export const issues: Issue[] = [
  makeIssue({
    number: 18,
    title: "Publish CLI binaries",
    assignee: me,
    priority: 4,
  }),
  makeIssue({
    number: 15,
    title: "Add Clerk sign-in",
    assignee: me,
    state: states[1],
    priority: 3,
  }),
  makeIssue({
    number: 12,
    title: "Ship the first slice",
    assignee: me,
    state: states[2],
    priority: 2,
    project: projects[0],
    blockers: [blocker("ENG-20", "started"), blocker("ENG-21", "duplicate")],
  }),
  makeIssue({
    number: 9,
    title: "Write the plan",
    assignee: me,
    state: states[3],
  }),
  makeIssue({
    number: 1,
    title: "Rotate the keys",
    team: ops,
    state: states[5],
    assignee: people[1],
  }),
];
