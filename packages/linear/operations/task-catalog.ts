import { ToolError, withWhatStays } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import type { LinearContext } from "../connect";
import { collect, collectAll, pageOf } from "../pages";
import { readLabels } from "./find/label";
import { pickOne } from "./find/pick-one";
import { findProject } from "./find/project";
import { findTeam } from "./find/team";
import { save } from "./save";
import { createIssueIn, moveIssue } from "./task-changes";

const projectRow = z.object({ id: z.string(), name: z.string(), url: z.url() });
const projects = z.object({ projects: pageOf(projectRow) });

export async function searchTaskProjects(
  client: LinearClient,
  query: string,
  limit: number,
  pageToken?: string,
) {
  const filter = { name: { containsIgnoreCase: query } };
  const { nodes, ...more } = await collect(
    limit,
    async (page) =>
      (
        await client.query(
          `query SearchTaskProjects($filter: ProjectFilter, $first: Int!, $after: String) {
          projects(filter: $filter, first: $first, after: $after) {
            nodes { id name url }
            pageInfo { hasNextPage endCursor }
          }
        }`,
          { filter, ...page },
          projects,
        )
      ).projects,
    pageToken,
  );
  return { projects: nodes, ...more };
}

const related = z.object({
  identifier: z.string(),
  state: z.object({ type: z.string() }),
});
const directions = ["relations", "inverseRelations"] as const;

export async function taskDependencies(client: LinearClient, id: string) {
  const [blocks = [], blockedBy = []] = await Promise.all(
    directions.map((field) => {
      const outgoing = field === "relations";
      const other = outgoing ? "relatedIssue" : "issue";
      const schema = z.object({
        issue: z.object({
          links: pageOf(z.object({ type: z.string(), other: related })),
        }),
      });
      return collectAll(async (page) => {
        const { issue } = await client.query(
          `query ${outgoing ? "TaskBlocks" : "TaskBlockedBy"}($id: String!, $first: Int!, $after: String) {
            issue(id: $id) {
              links: ${field}(first: $first, after: $after) {
                nodes { type other: ${other} { identifier state { type } } }
                pageInfo { hasNextPage endCursor }
              }
            }
          }`,
          { id, ...page },
          schema,
        );
        const result = issue.links;
        return {
          ...result,
          nodes: result.nodes.flatMap((relation) =>
            relation.type === "blocks"
              ? [
                  {
                    task: relation.other.identifier,
                    state: relation.other.state.type,
                  },
                ]
              : [],
          ),
        };
      });
    }),
  );
  return { blocks, blockedBy };
}

interface DraftTask {
  title: string;
  description: string;
  kind: "task" | "idea" | "spike";
  difficulty: "Light" | "Standard" | "Hard";
  sensitive: boolean;
  project: string;
  team?: string | undefined;
  blockers: readonly string[];
}

const destination = z.object({
  issue: z
    .object({
      id: z.string(),
      identifier: z.string(),
      archivedAt: z.string().nullable(),
      trashed: z.boolean().nullable(),
      project: z.object({ id: z.string() }).nullable(),
    })
    .nullable(),
});

export async function prepareTask(
  { client, defaultTeam }: LinearContext,
  draft: DraftTask,
  worker?: { projectId: string; teamId: string },
) {
  const project = await findProject(client, draft.project);
  if (worker && worker.projectId !== project.id) {
    throw new ToolError(
      "not_allowed",
      "A worker can add tasks only to its own plan.",
    );
  }
  const teamRef = draft.team ?? worker?.teamId ?? defaultTeam;
  if (!teamRef)
    throw new ToolError(
      "invalid_input",
      "Choose the Linear team for this task.",
    );
  const team = await findTeam(client, teamRef);
  if (worker && worker.teamId !== team.id) {
    throw new ToolError("not_allowed", "Use your run's Linear team.");
  }
  const names = [
    { name: draft.difficulty, group: "Difficulty" },
    ...(draft.sensitive ? [{ name: "Sensitive", group: null }] : []),
    ...(draft.kind === "task"
      ? []
      : [{ name: draft.kind === "idea" ? "Idea" : "Spike", group: null }]),
  ];
  const warningCount = client.warnings.length;
  const [labelPage, blockers] = await Promise.all([
    readLabels(client, { name: { in: names.map(({ name }) => name) } }),
    Promise.all(
      draft.blockers.map(async (id) => {
        const { issue } = await client.query(
          `query TaskBlocker($id: String!) {
          issue(id: $id) { id identifier archivedAt trashed project { id } }
        }`,
          { id },
          destination,
        );
        if (
          !issue ||
          issue.archivedAt ||
          issue.trashed ||
          (issue.id !== id && issue.identifier !== id)
        ) {
          throw new ToolError(
            "invalid_input",
            "Choose blockers by exact task number or ID.",
          );
        }
        if (worker && issue.project?.id !== project.id) {
          throw new ToolError(
            "not_allowed",
            "A worker can use blockers only from its own plan.",
          );
        }
        return issue;
      }),
    ),
  ]);
  if (client.warnings.length !== warningCount || labelPage.hasMore) {
    throw new ToolError(
      "upstream",
      "Linear returned incomplete labels or blockers.",
    );
  }
  const labelIds = names.map(
    ({ name, group }) =>
      pickOne(
        "label",
        name,
        labelPage.nodes.filter(
          (label) =>
            label.name === name &&
            (label.parent?.name ?? null) === group &&
            !label.isGroup &&
            (label.team === null || label.team.id === team.id),
        ),
        (label) => label.id,
      ).id,
  );
  const links = [
    ...new Map(blockers.map((issue) => [issue.id, issue])).values(),
  ];
  const { title, description } = draft;
  return {
    description: [
      `Create ${draft.kind} "${title}" in ${project.name} (${project.id}), team ${team.key}.`,
      `Labels: ${names.map(({ name }) => name).join(", ")}.`,
      ...(links.length
        ? [
            `Blocked by: ${links.map(({ identifier }) => identifier).join(", ")}.`,
          ]
        : []),
      description,
    ].join("\n\n"),
    async apply(id: string, byline: string) {
      const build = draft.kind === "task";
      const stage = links.length > 0;
      const issue = await withWhatStays(
        `Check Linear for issue ID ${id} before trying again.`,
        () =>
          createIssueIn(
            client,
            {
              id,
              title,
              description: `${byline}\n\n${description}`,
              teamId: team.id,
              projectId: project.id,
              labelIds,
            },
            !build || stage ? "backlog" : "unstarted",
          ),
      );
      await withWhatStays(
        `${issue.identifier} was created. Check its blockers and state in Linear before continuing.`,
        async () => {
          for (const blocker of links) {
            await save(client, {
              document: `mutation TaskBlock($input: IssueRelationCreateInput!) {
                issueRelationCreate(input: $input) { success }
              }`,
              field: "issueRelationCreate",
              variables: {
                input: {
                  issueId: blocker.id,
                  relatedIssueId: issue.id,
                  type: "blocks",
                },
              },
              result: z.object({}),
              toDo: "add the task blocker",
            });
          }
          if (
            build &&
            stage &&
            !(await moveIssue(client, issue.id, {
              from: "backlog",
              to: "unstarted",
            }))
          ) {
            throw new ToolError(
              "upstream",
              "The new task's state changed in Linear.",
            );
          }
        },
      );
      return issue;
    },
  };
}
