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
  content: null as string | null,
  lead: me as Person,
  teams: { nodes: [eng] as (typeof teams)[number][] },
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

const label = (
  n: number,
  name: string,
  team: (typeof teams)[number] | null,
  more: { isGroup?: boolean; parent?: { name: string } } = {},
) => ({
  id: id(n),
  name,
  team,
  description: null as string | null,
  color: "#EB5757",
  isGroup: false,
  parent: null as { name: string } | null,
  ...more,
});

export const labels = [
  label(70, "bug", null),
  label(71, "feature", eng),
  label(72, "on-call", ops),
  // The same name for everybody and for one team.
  label(73, "docs", null),
  label(74, "Docs", eng),
  label(75, "Area", null, { isGroup: true }),
  label(76, "api", null, { parent: { name: "Area" } }),
];
export const taskLabels = {
  light: label(77, "Light", eng, { parent: { name: "Difficulty" } }),
  standard: label(78, "Standard", eng, { parent: { name: "Difficulty" } }),
  hard: label(79, "Hard", eng, { parent: { name: "Difficulty" } }),
  sensitive: label(80, "Sensitive", eng),
};
export type Label = (typeof labels)[number];

interface Link {
  id?: string;
  type: string;
  issue: {
    id?: string;
    identifier: string;
    title: string;
    state: { type: string };
  };
}

type Person = Pick<
  (typeof people)[number],
  "id" | "name" | "displayName"
> | null;

export interface Comment {
  id: string;
  body: string;
  url: string;
  createdAt: string;
  editedAt: string | null;
  resolvedAt: null;
  parent: { id: string } | null;
  user: Person;
  externalUser: { name: string } | null;
  botActor: null;
}

export const makeComment = (
  issueUrl: string,
  fields: Partial<Comment> & { body: string },
): Comment => {
  const commentId = fields.id ?? newId();
  return {
    id: commentId,
    url: `${issueUrl}#comment-${commentId}`,
    createdAt: "2026-02-01T00:00:00.000Z",
    editedAt: null,
    resolvedAt: null,
    parent: null,
    user: me,
    externalUser: null,
    botActor: null,
    ...fields,
  };
};

/** The links on each issue, by the issue's ID. */
export const attachments = new Map<
  string,
  { id: string; title: string; url: string }[]
>();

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
    dueDate: null as string | null,
    estimate: null as number | null,
    archivedAt: null as string | null,
    trashed: null as true | null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    cycle: null as (typeof cycles)[number] | null,
    parent: null as { id: string; identifier: string; title: string } | null,
    labels: { nodes: labels.slice(0, 1) },
    children: {
      nodes: [] as { identifier: string; title: string }[],
      pageInfo: { hasNextPage: false },
    },
    relations: {
      nodes: [] as {
        id: string;
        type: string;
        relatedIssue: { id: string; identifier: string; title: string };
      }[],
    },
    inverseRelations: { nodes: blockers },
    comments: { nodes: [] as Comment[], pageInfo: { hasNextPage: false } },
  };
}
export type Issue = ReturnType<typeof makeIssue>;

/** An issue inside another one. */
export const briefly = ({ id, identifier, title, state }: Issue) => ({
  id,
  identifier,
  title,
  state: { type: state?.type ?? "" },
});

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

/** For tests that change things, so the ones above stay as they are. */
export const spare = [
  makeIssue({ number: 31, title: "Spare one", description: "Old words" }),
  makeIssue({ number: 32, title: "Spare two" }),
  makeIssue({ number: 33, title: "Spare child" }),
] as const;
const [spareOne, , spareChild] = spare;
spareChild.parent = briefly(spareOne);
spareOne.children.nodes.push(briefly(spareChild));
issues.push(...spare);
export const [COMMENT_ON_SPARE, ANSWER_ON_SPARE, COMMENT_BY_SAM] = [
  id(80),
  id(81),
  id(82),
];
spareOne.comments.nodes.push(
  makeComment(spareOne.url, { id: COMMENT_ON_SPARE, body: "What about this?" }),
  makeComment(spareOne.url, {
    id: ANSWER_ON_SPARE,
    body: "Yes",
    parent: { id: COMMENT_ON_SPARE },
  }),
  makeComment(spareOne.url, {
    id: COMMENT_BY_SAM,
    body: "Mine",
    user: people[1],
  }),
);

/** For the hosted app's test, which makes each change twice: these answer and stay as they are. */
export const STEADY_LINK = id(83);
export const STEADY_DOCUMENT = id(84);
export const STEADY_LABEL = "Steady";
const steady = [
  makeIssue({ number: 41, title: "Steady one" }),
  makeIssue({ number: 42, title: "Steady two" }),
] as const;
issues.push(...steady);
steady[0].relations.nodes.push({
  id: STEADY_LINK,
  type: "blocks",
  relatedIssue: steady[1],
});

export const makeDocument = (title: string, content: string | null) => ({
  id: newId(),
  title,
  content,
  url: `https://linear.app/example/document/${title.toLowerCase()}`,
  updatedAt: "2026-03-01T00:00:00.000Z",
  trashed: null as true | null,
  project: null as (typeof projects)[number] | null,
  issue: null as Issue | null,
  team: null as (typeof teams)[number] | null,
  updatedBy: me as Person,
});

export const documents = [
  makeDocument("Runbook", "First, breathe."),
  makeDocument("Notes", "One"),
  makeDocument("notes", "Two"),
];
documents.push({
  ...makeDocument("Steady", "As it is."),
  id: STEADY_DOCUMENT,
});
documents[0] && Object.assign(documents[0], { project: projects[0] });

export const projectUpdates = [
  {
    id: id(90),
    body: "Going well",
    health: "onTrack",
    url: "https://linear.app/example/project/50#update-90",
    createdAt: "2026-02-01T00:00:00.000Z",
    user: me as NonNullable<Person>,
    project: { id: projects[0]?.id ?? "", name: "Launch" },
  },
];

const entry = (fields: object) => ({
  id: newId(),
  createdAt: "2026-02-03T00:00:00.000Z",
  actor: me,
  botActor: null,
  fromTitle: null,
  toTitle: null,
  fromState: null,
  toState: null,
  fromPriority: null,
  toPriority: null,
  fromAssignee: null,
  toAssignee: null,
  fromEstimate: null,
  toEstimate: null,
  fromProject: null,
  toProject: null,
  fromCycle: null,
  toCycle: null,
  fromParent: null,
  toParent: null,
  fromDueDate: null,
  toDueDate: null,
  fromTeam: null,
  toTeam: null,
  addedLabels: null,
  removedLabels: null,
  attachment: null,
  relationChanges: null,
  updatedDescription: null,
  archived: null,
  trashed: null,
  ...fields,
});

/** What happened to every issue here, newest first. */
export const history = [
  entry({
    fromAssignee: people[1],
    fromPriority: 0,
    toPriority: 2,
    addedLabels: [labels[0]],
    updatedDescription: true,
  }),
  entry({
    actor: null,
    botActor: { name: "GitHub" },
    fromState: states[1],
    toState: states[2],
    relationChanges: [{ identifier: "ENG-20", type: "ab" }],
  }),
  entry({}),
];
