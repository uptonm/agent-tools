import {
  cycles,
  type Issue,
  issues,
  makeIssue,
  me,
  newId,
  newNumber,
  people,
  projectStatuses,
  projects,
  states,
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
  term: string;
  input: Record<string, string>;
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

function change(issue: Issue, input: Variables["input"]): void {
  const { stateId, assigneeId, projectId, ...rest } = input;
  Object.assign(issue, rest);
  if (stateId) issue.state = find("WorkflowState", states, stateId);
  if (assigneeId) issue.assignee = find("User", people, assigneeId);
  if (projectId) issue.project = find("Project", projects, projectId);
}

const mine = () => issues.filter((issue) => issue.assignee === me);

const activeCycles = () =>
  cycles
    .filter(({ endsAt }) => Date.parse(endsAt) > Date.now())
    .map((cycle) => ({ ...cycle, isActive: true }));

/** By the name each operation has in the connector. */
const OPERATIONS: Record<string, (variables: Variables) => Data> = {
  Who: () => ({ viewer: me, organization: { name: "Example" } }),
  Me: () => ({ viewer: me }),
  Teams: (variables) => ({ teams: page(teams, variables) }),
  States: (variables) => ({ workflowStates: page(states, variables) }),
  People: (variables) => ({ users: page(people, variables) }),
  Issues: (variables) => ({ issues: page(issues, variables) }),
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
  IssueTeam: ({ id }) => ({ issue: find("Issue", issues, id) }),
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
  CreateComment: ({ input }) => {
    const { issueId = "", body = "" } = input;
    const issue = issues.find(({ id, identifier }) =>
      [id, identifier].includes(issueId),
    );
    if (!issue) throw new Refusal("issue not found");
    const comment = { id: newId(), body };
    issue.comments.nodes.push(comment);
    const url = `${issue.url}#comment-${comment.id}`;
    return {
      commentCreate: { success: true, comment: { ...comment, url, issue } },
    };
  },
  Projects: (variables) => ({ projects: page(projects, variables) }),
  ProjectsNamed: (variables) => ({ projects: page(projects, variables) }),
  Project: ({ id }) => ({ project: find("Project", projects, id) }),
  ProjectStatuses: () => ({ projectStatuses: { nodes: projectStatuses } }),
  UpdateProject: ({ id, input }) => {
    const project = find("Project", projects, id);
    const { statusId, ...rest } = input;
    Object.assign(project, rest);
    if (statusId) {
      project.status = find("ProjectStatus", projectStatuses, statusId);
    }
    return { projectUpdate: { success: true, project } };
  },
  Cycles: ({ filter, ...variables }) => {
    const { isActive, ...rest } = filter ?? {};
    const nodes = isActive ? activeCycles() : cycles;
    return { cycles: page(nodes, { ...variables, filter: rest }) };
  },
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
