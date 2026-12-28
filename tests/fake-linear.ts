import {
  attachments,
  briefly,
  cycles,
  documents,
  history,
  type Issue,
  issues,
  type Label,
  labels,
  makeComment,
  makeDocument,
  makeIssue,
  me,
  newId,
  newNumber,
  people,
  projectStatuses,
  projects,
  projectUpdates,
  STEADY_DOCUMENT,
  STEADY_LABEL,
  STEADY_LINK,
  states,
  taskLabels,
  teams,
} from "./fake-linear-data.ts";
import { answerSignIn, scopesOf } from "./fake-linear-sign-in.ts";

/**
 * Stands in for Linear: importing this answers api.linear.app from memory.
 * Preload it to run the real CLI or the real server without a Linear account.
 * Its refusals are copied from what the real one sends.
 */

/** A personal API key, from before the Connect button. */
export const FAKE_KEY = "fake-linear-key";

type Data = Record<string, unknown>;

/** Each operation gets only some of these. */
interface Variables {
  id: string;
  teamId: string;
  issueId: string;
  url: string;
  title?: string;
  term: string;
  archived?: boolean;
  /** Each operation knows what it takes. */
  // biome-ignore lint/suspicious/noExplicitAny: it's Linear's input, unchecked.
  input: Record<string, any>;
  filter?: Data;
  first: number;
  after?: string;
}

/** A refusal in Linear's words. */
class Refusal extends Error {}

const COMPARE: Record<string, (value: unknown, wanted: unknown) => boolean> = {
  eq: (value, wanted) => value === wanted,
  eqIgnoreCase: (value, wanted) =>
    String(value).toLowerCase() === String(wanted).toLowerCase(),
  in: (value, wanted) => (wanted as unknown[]).includes(value),
  nin: (value, wanted) => !(wanted as unknown[]).includes(value),
  gte: (value, wanted) =>
    Date.parse(String(value)) >= Date.parse(String(wanted)),
  null: (value, wanted) => (value === null) === wanted,
  containsIgnoreCase: (value, wanted) =>
    String(value).toLowerCase().includes(String(wanted).toLowerCase()),
};

/** Applies the parts of Linear's filters that the tools use. */
function matches(value: unknown, filter: unknown): boolean {
  return Object.entries((filter ?? {}) as Data).every(([key, wanted]) => {
    if (key === "or") {
      return (wanted as unknown[]).some((each) => matches(value, each));
    }
    const compare = COMPARE[key];
    if (compare) return compare(value, wanted);
    if (value === null) return false;
    if (!(key in (value as Data))) throw new Refusal(`Can't filter on ${key}`);
    return matches((value as Data)[key], wanted);
  });
}

/** One page. The cursor is the position of the last node. */
function page(
  nodes: readonly unknown[],
  variables: Pick<Variables, "filter" | "first" | "after">,
) {
  const { filter, first, after } = variables;
  const found = nodes.filter((node) => matches(node, filter));
  const start = after ? Number(after) : 0;
  const end = start + Number(first);
  return {
    nodes: found.slice(start, end),
    pageInfo: { hasNextPage: end < found.length, endCursor: String(end) },
  };
}

function find<Item extends { id: string }>(
  what: string,
  items: readonly Item[],
  id: string,
): Item {
  const item = items.find(
    (each) =>
      each.id === id || ("identifier" in each && each.identifier === id),
  );
  if (!item) throw new Refusal(`Entity not found: ${what}`);
  return item;
}

/** Null empties a field, and leaving it out keeps what is there. */
const lookUp = <Item extends { id: string }>(
  what: string,
  items: readonly Item[],
  id: string | null,
) => (id === null ? null : find(what, items, id));

function change(issue: Issue, input: Variables["input"]): void {
  const { stateId, assigneeId, projectId, cycleId, parentId, ...others } =
    input;
  const { labelIds, addedLabelIds, removedLabelIds, ...rest } = others;
  Object.assign(issue, rest);
  if (stateId) issue.state = find("WorkflowState", states, stateId);
  if (assigneeId !== undefined) {
    issue.assignee = lookUp("User", people, assigneeId);
  }
  if (projectId !== undefined) {
    issue.project = lookUp("Project", projects, projectId);
  }
  if (cycleId !== undefined) issue.cycle = lookUp("Cycle", cycles, cycleId);
  if (parentId !== undefined) {
    const parent = lookUp("Issue", issues, parentId);
    issue.parent = parent && briefly(parent);
  }
  const labelled = (ids: string[]): Label[] =>
    ids.map((id) =>
      find("IssueLabel", [...labels, ...Object.values(taskLabels)], id),
    );
  if (labelIds) issue.labels = { nodes: labelled(labelIds) };
  const kept = issue.labels.nodes.filter(
    ({ id }) => !(removedLabelIds ?? []).includes(id),
  );
  issue.labels = { nodes: [...kept, ...labelled(addedLabelIds ?? [])] };
}

/** With its sub-issues, as Linear does. */
function move(id: string, to: Pick<Issue, "archivedAt" | "trashed">): Data {
  const issue = find("Issue", issues, id);
  const children = issues.filter(({ parent }) => parent?.id === issue.id);
  for (const each of [issue, ...children]) Object.assign(each, to);
  return { success: true };
}
const ARCHIVED_AT = "2026-04-01T00:00:00.000Z";

const allComments = () =>
  issues.flatMap((issue) =>
    issue.comments.nodes.map((comment) => ({ issue, comment })),
  );

function changeProject(
  project: (typeof projects)[number],
  { statusId, leadId, teamIds: _, ...rest }: Variables["input"],
) {
  Object.assign(project, rest);
  if (statusId) {
    project.status = find("ProjectStatus", projectStatuses, statusId);
  }
  if (leadId !== undefined) project.lead = lookUp("User", people, leadId);
}

const mine = () => issues.filter((issue) => issue.assignee === me);

const activeCycles = () =>
  cycles
    .filter(({ endsAt }) => Date.parse(endsAt) > Date.now())
    .map((cycle) => ({ ...cycle, isActive: true }));

const withIssuePages = (issue: Issue) => ({
  ...issue,
  labels: page(issue.labels.nodes, { first: 50 }),
  inverseRelations: page(issue.inverseRelations.nodes, { first: 25 }),
});

const taskChildren = (id: string) =>
  issues.filter((issue) => issue.parent?.id === id);
const withTaskDetail = (issue: Issue) => ({
  ...withIssuePages(issue),
  detailProject: issue.project,
  children: page(taskChildren(issue.id), { first: 1 }),
});

/** By the name each operation has in the connector. */
const OPERATIONS: Record<string, (variables: Variables) => Data> = {
  Who: () => ({ viewer: me, organization: { name: "Example" } }),
  Me: () => ({ viewer: me }),
  Teams: (variables) => ({ teams: page(teams, variables) }),
  States: (variables) => ({ workflowStates: page(states, variables) }),
  People: (variables) => ({ users: page(people, variables) }),
  Issues: ({ archived, ...variables }) => ({
    issues: page(
      issues.filter(
        ({ archivedAt, trashed }) => !trashed && (archived || !archivedAt),
      ),
      variables,
    ),
  }),
  PlanIssues: (variables) => ({
    issues: page(
      issues
        .filter(({ archivedAt, trashed }) => !trashed && !archivedAt)
        .map(withIssuePages),
      variables,
    ),
  }),
  TaskList: ({ archived, ...variables }) => ({
    issues: page(
      issues
        .filter(
          ({ archivedAt, trashed }) => !trashed && (archived || !archivedAt),
        )
        .map(withIssuePages),
      variables,
    ),
  }),
  TaskListSearch: (variables) => ({
    issues: page(
      issues
        .filter(({ archivedAt, trashed }) => !trashed && !archivedAt)
        .map(withIssuePages),
      variables,
    ),
  }),
  QueuePickupIssue: ({ id }) => ({
    issue: withIssuePages(find("Issue", issues, id)),
  }),
  TaskListIssue: ({ id }) => ({
    issue: withIssuePages(find("Issue", issues, id)),
  }),
  TaskDetail: ({ id }) => ({
    issue: withTaskDetail(find("Issue", issues, id)),
  }),
  TaskDetailChildren: ({ id, ...variables }) => ({
    issue: { children: page(taskChildren(id).map(withTaskDetail), variables) },
  }),
  TaskIssueLabels: ({ id, ...variables }) => ({
    issue: { labels: page(find("Issue", issues, id).labels.nodes, variables) },
  }),
  PlanIssueRelations: ({ id, ...variables }) => ({
    issue: {
      inverseRelations: page(
        find("Issue", issues, id).inverseRelations.nodes,
        variables,
      ),
    },
  }),
  SearchTaskProjects: (variables) => ({ projects: page(projects, variables) }),
  TaskBlocker: ({ id }) => ({ issue: find("Issue", issues, id) }),
  TaskBlocks: ({ id, ...variables }) => {
    const issue = find("Issue", issues, id);
    return {
      issue: {
        links: page(
          issue.relations.nodes.map(({ relatedIssue, type }) => ({
            type,
            other: find("Issue", issues, relatedIssue.id),
          })),
          variables,
        ),
      },
    };
  },
  TaskBlockedBy: ({ id, ...variables }) => {
    const issue = find("Issue", issues, id);
    return {
      issue: {
        links: page(
          issue.inverseRelations.nodes.map(({ issue, type }) => ({
            type,
            other: find("Issue", issues, issue.id ?? issue.identifier),
          })),
          variables,
        ),
      },
    };
  },
  TaskBlock: (variables) => OPERATIONS.LinkIssues?.(variables) ?? {},
  TaskProjects: (variables) => ({ projects: page(projects, variables) }),
  TaskState: ({ id }) => ({ issue: find("Issue", issues, id) }),
  // In the order of the board, which is the order of the list here.
  TaskStates: (variables) => ({
    workflowStates: page(
      states.map((state, position) => ({ ...state, position })),
      variables,
    ),
  }),
  MyIssues: (variables) => ({
    viewer: { assignedIssues: page(mine(), variables) },
  }),
  MyActiveIssues: (variables) => ({
    viewer: { assignedIssues: page(mine(), variables) },
  }),
  SearchIssues: ({ term, ...variables }) => ({
    searchIssues: page(
      issues.filter(({ title }) =>
        title.toLowerCase().includes(term.toLowerCase()),
      ),
      variables,
    ),
  }),
  Issue: ({ id }) => ({ issue: find("Issue", issues, id) }),
  IssueHistory: ({ id, ...variables }) => {
    const { identifier, title, createdAt } = find("Issue", issues, id);
    const about = { identifier, title, createdAt, creator: me };
    return { issue: { ...about, history: page(history, variables) } };
  },
  IssueNow: ({ id }) => ({ issue: find("Issue", issues, id) }),
  Links: ({ id }) => ({ issue: find("Issue", issues, id) }),
  LinkIssues: ({ input }) => {
    const issue = find("Issue", issues, input.issueId);
    const relatedIssue = find("Issue", issues, input.relatedIssueId);
    const link = { id: newId(), type: input.type };
    issue.relations.nodes = issue.relations.nodes.filter(
      (each) => each.relatedIssue.id !== relatedIssue.id,
    );
    issue.relations.nodes.push({
      ...link,
      relatedIssue: briefly(relatedIssue),
    });
    relatedIssue.inverseRelations.nodes =
      relatedIssue.inverseRelations.nodes.filter(
        (each) => each.issue.id !== issue.id,
      );
    relatedIssue.inverseRelations.nodes.push({
      ...link,
      issue: briefly(issue),
    });
    if (input.type === "duplicate") {
      issue.state = states.find(({ type }) => type === "duplicate");
    }
    return { issueRelationCreate: { success: true, issueRelation: link } };
  },
  UnlinkIssues: ({ id }) => {
    const isOther = (each: { id?: string }) =>
      each.id !== id || id === STEADY_LINK;
    for (const { relations, inverseRelations } of issues) {
      relations.nodes = relations.nodes.filter(isOther);
      inverseRelations.nodes = inverseRelations.nodes.filter(isOther);
    }
    return { issueRelationDelete: { success: true } };
  },
  ArchiveIssue: ({ id }) => ({
    issueArchive: move(id, { archivedAt: ARCHIVED_AT, trashed: null }),
  }),
  RestoreIssue: ({ id }) => ({
    issueUnarchive: move(id, { archivedAt: null, trashed: null }),
  }),
  DeleteIssue: ({ id }) => ({
    issueDelete: move(id, { archivedAt: ARCHIVED_AT, trashed: true }),
  }),
  AttachLink: ({ issueId, url, title }) => {
    const issue = find("Issue", issues, issueId);
    const attachment = { id: newId(), title: title ?? url, url };
    // One for each address, as Linear keeps them.
    const before = (attachments.get(issue.id) ?? []).filter(
      (each) => each.url !== url,
    );
    attachments.set(issue.id, [...before, attachment]);
    return { attachmentLinkURL: { success: true, attachment } };
  },
  CreateIssue: ({ input }) => {
    const { title, teamId, ...rest } = input;
    const issue = makeIssue({
      number: newNumber(),
      title: title ?? "",
      team: find("Team", teams, teamId ?? ""),
    });
    change(issue, rest);
    issues.push(issue);
    return { issueCreate: { success: true, issue } };
  },
  UpdateIssue: ({ id, input }) => {
    const issue = find("Issue", issues, id);
    change(issue, input);
    return { issueUpdate: { success: true, issue } };
  },
  TaskCommentIssue: ({ id }) => ({ issue: find("Issue", issues, id) }),
  CreateComment: ({ input }) => {
    const { id: commentId, issueId = "", body = "", parentId } = input;
    const issue = issues.find(({ id, identifier }) =>
      [id, identifier].includes(issueId),
    );
    if (!issue) throw new Refusal("issue not found");
    const parent = parentId
      ? issue.comments.nodes.find(({ id }) => id === parentId)
      : null;
    if (parent === undefined) throw new Refusal("comment not found");
    // Linear wants the comment at the top of the thread.
    if (parent?.parent) throw new Refusal("Parent comment is a reply");
    const comment = makeComment(issue.url, {
      body,
      parent,
      ...(commentId && { id: commentId }),
    });
    issue.comments.nodes.push(comment);
    return { commentCreate: { success: true, comment: { ...comment, issue } } };
  },
  Comments: ({ id, ...variables }) => {
    const issue = find("Issue", issues, id);
    const newestFirst = issue.comments.nodes.toReversed();
    return { issue: { ...issue, comments: page(newestFirst, variables) } };
  },
  Comment: ({ id }) => {
    const found = allComments().find(({ comment }) => comment.id === id);
    if (!found) throw new Refusal("Entity not found: Comment");
    return { viewer: me, comment: { ...found.comment, issue: found.issue } };
  },
  UpdateComment: ({ id, input }) => {
    const found = allComments().find(({ comment }) => comment.id === id);
    if (!found) throw new Refusal("Entity not found: Comment");
    Object.assign(found.comment, input, { editedAt: new Date().toISOString() });
    return { commentUpdate: { success: true, comment: found.comment } };
  },
  Labels: (variables) => ({
    issueLabels: page([...labels, ...Object.values(taskLabels)], variables),
  }),
  CreateLabel: ({ input }) => {
    const { teamId, parentId, ...rest } = input;
    const team = lookUp("Team", teams, teamId ?? null);
    const isTaken = labels.some(
      (each) => each.name === rest.name && each.team === team,
    );
    if (isTaken) throw new Refusal("Duplicate label name");
    const [first] = labels;
    if (!first) throw new Error("The fake has no labels.");
    const group = parentId ? find("IssueLabel", labels, parentId) : null;
    if (group && !group.isGroup) throw new Refusal("Parent must be a group");
    const issueLabel = {
      ...first,
      ...rest,
      id: newId(),
      team,
      parent: group && { name: group.name },
    };
    if (issueLabel.name !== STEADY_LABEL) labels.push(issueLabel);
    return { issueLabelCreate: { success: true, issueLabel } };
  },
  Everyone: (variables) => {
    const more = { admin: false, guest: false, app: false };
    const everyone = people.map((each) => ({
      ...each,
      ...more,
      isMe: each === me,
    }));
    return { users: page(everyone, variables) };
  },
  Documents: (variables) => ({
    documents: page(
      documents.filter(({ trashed }) => !trashed),
      variables,
    ),
  }),
  Document: ({ id }) => ({ document: find("Document", documents, id) }),
  CreateDocument: ({ input }) => {
    const document = makeDocument(input.title, input.content ?? null);
    const { projectId = null, issueId = null, teamId = null } = input;
    document.project = lookUp("Project", projects, projectId);
    document.issue = lookUp("Issue", issues, issueId);
    document.team = lookUp("Team", teams, teamId);
    documents.push(document);
    return { documentCreate: { success: true, document } };
  },
  UpdateDocument: ({ id, input }) => {
    const document = find("Document", documents, id);
    Object.assign(document, input);
    return { documentUpdate: { success: true, document } };
  },
  DeleteDocument: ({ id }) => {
    const document = find("Document", documents, id);
    if (id !== STEADY_DOCUMENT) document.trashed = true;
    return { documentDelete: { success: true } };
  },
  ProjectUpdates: (variables) => ({
    projectUpdates: page(projectUpdates.toReversed(), variables),
  }),
  CreateProjectUpdate: ({ input }) => {
    const { projectId, body, health } = input;
    const project = find("Project", projects, projectId);
    const projectUpdate = {
      id: newId(),
      body,
      health,
      url: `${project.url}#update`,
      createdAt: "2026-05-01T00:00:00.000Z",
      user: me,
      project,
    };
    projectUpdates.push(projectUpdate);
    project.health = health;
    return { projectUpdateCreate: { success: true, projectUpdate } };
  },
  CreateProject: ({ input }) => {
    const [first] = projects;
    if (!first) throw new Error("The fake has no projects.");
    const team = find("Team", teams, input.teamIds[0]);
    const project = {
      ...first,
      id: newId(),
      health: null,
      description: "",
      content: null,
      lead: null,
      startDate: null,
      targetDate: null,
      teams: { nodes: [team] },
    };
    changeProject(project, input);
    projects.push(project);
    return { projectCreate: { success: true, project } };
  },
  Projects: (variables) => ({ projects: page(projects, variables) }),
  ProjectsNamed: (variables) => ({ projects: page(projects, variables) }),
  Project: ({ id }) => ({ project: find("Project", projects, id) }),
  ProjectStatuses: () => ({ projectStatuses: { nodes: projectStatuses } }),
  UpdateProject: ({ id, input }) => {
    const project = find("Project", projects, id);
    changeProject(project, input);
    return { projectUpdate: { success: true, project } };
  },
  Cycles: ({ filter, ...variables }) => {
    const { isActive, ...rest } = filter ?? {};
    const nodes = isActive ? activeCycles() : cycles;
    return { cycles: page(nodes, { ...variables, filter: rest }) };
  },
  CyclesOf: (variables) => ({ cycles: page(cycles, variables) }),
  ActiveCycle: ({ teamId }) => ({
    team: {
      activeCycle:
        activeCycles().find(({ team }) => team.id === teamId) ?? null,
    },
  }),
};

const realFetch = globalThis.fetch;

async function fakeFetch(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  const { host, pathname } = new URL(request.url);
  if (host !== "api.linear.app") return realFetch(input, init);
  if (pathname.startsWith("/oauth/")) return answerSignIn(request);
  const authorization = request.headers.get("authorization") ?? "";
  const scopes =
    authorization === FAKE_KEY ? ["read", "write"] : scopesOf(authorization);
  const { query, variables } = await request.json();
  const needed = query.trimStart().startsWith("mutation") ? "write" : "read";
  if (!scopes?.includes(needed)) {
    return Response.json({ errors: [{ message: "bad key" }] }, { status: 401 });
  }
  const name = query.match(/(?:query|mutation) (\w+)/)?.[1];
  const answer = OPERATIONS[name];
  try {
    if (variables.term === "too much") throw new Refusal("Query too complex");
    if (!answer) throw new Refusal(`The fake has no operation ${name}`);
    const errors =
      variables.term === "partly"
        ? [{ message: "Search is behind" }]
        : undefined;
    return Response.json({ data: answer(variables), errors });
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    const { message } = error;
    const extensions = { code: "INPUT_ERROR" };
    return Response.json(
      { data: null, errors: [{ message, extensions }] },
      { status: message === "Query too complex" ? 400 : 200 },
    );
  }
}

globalThis.fetch = Object.assign(fakeFetch, realFetch);
