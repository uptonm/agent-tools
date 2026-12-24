import { z } from "zod";
import type { LinearClient } from "../client";
import { collect, pageOf } from "../pages";
import { cycleName } from "./find/cycle";
import { PRIORITIES } from "./priority";

const PERSON = "{ name displayName }";

const HISTORY = `
  query IssueHistory($id: String!, $first: Int!, $after: String) {
    issue(id: $id) {
      identifier title createdAt
      creator ${PERSON}
      history(first: $first, after: $after) {
        nodes {
          id createdAt
          actor ${PERSON}
          botActor { name }
          fromTitle toTitle
          fromState { name } toState { name }
          fromPriority toPriority
          fromAssignee ${PERSON} toAssignee ${PERSON}
          fromEstimate toEstimate
          fromProject { name } toProject { name }
          fromCycle { number name } toCycle { number name }
          fromParent { identifier } toParent { identifier }
          fromDueDate toDueDate
          fromTeam { key } toTeam { key }
          addedLabels { name } removedLabels { name }
          attachment { title }
          relationChanges { identifier type }
          updatedDescription archived trashed
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const personSchema = z
  .object({ name: z.string(), displayName: z.string() })
  .transform(({ name, displayName }) => displayName || name)
  .nullable();
const nameSchema = z
  .object({ name: z.string() })
  .transform(({ name }) => name)
  .nullable();
const cycleSchema = z
  .object({ number: z.number(), name: z.string().nullable() })
  .transform(cycleName)
  .nullable();
const issueSchema = z
  .object({ identifier: z.string() })
  .transform(({ identifier }) => identifier)
  .nullable();
const teamSchema = z
  .object({ key: z.string() })
  .transform(({ key }) => key)
  .nullable();
const prioritySchema = z
  .number()
  .transform((number) => PRIORITIES[number] ?? String(number))
  .nullable();
const namesSchema = z
  .array(z.object({ name: z.string() }))
  .nullable()
  .transform((all) => (all ?? []).map(({ name }) => name));

const entrySchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  actor: personSchema,
  botActor: z.object({ name: z.string().nullable() }).nullable(),
  fromTitle: z.string().nullable(),
  toTitle: z.string().nullable(),
  fromState: nameSchema,
  toState: nameSchema,
  fromPriority: prioritySchema,
  toPriority: prioritySchema,
  fromAssignee: personSchema,
  toAssignee: personSchema,
  fromEstimate: z.number().nullable(),
  toEstimate: z.number().nullable(),
  fromProject: nameSchema,
  toProject: nameSchema,
  fromCycle: cycleSchema,
  toCycle: cycleSchema,
  fromParent: issueSchema,
  toParent: issueSchema,
  fromDueDate: z.string().nullable(),
  toDueDate: z.string().nullable(),
  fromTeam: teamSchema,
  toTeam: teamSchema,
  addedLabels: namesSchema,
  removedLabels: namesSchema,
  attachment: z.object({ title: z.string() }).nullable(),
  relationChanges: z
    .array(z.object({ identifier: z.string(), type: z.string() }))
    .nullable(),
  updatedDescription: z.boolean().nullable(),
  archived: z.boolean().nullable(),
  trashed: z.boolean().nullable(),
});
type Entry = z.output<typeof entrySchema>;

const historySchema = z.object({
  issue: z.object({
    identifier: z.string(),
    title: z.string(),
    createdAt: z.string(),
    creator: personSchema,
    history: pageOf(entrySchema),
  }),
});

/** Linear's codes for a change to a link, seen from this issue. */
const RELATIONS: Record<string, string> = {
  ax: "now blocks",
  rx: "no longer blocks",
  ab: "is now blocked by",
  rb: "is no longer blocked by",
  ar: "is now related to",
  rr: "is no longer related to",
  ad: "is now a duplicate of",
  rd: "is no longer a duplicate of",
  am: "now has the duplicate",
  rm: "no longer has the duplicate",
  br: "is no longer held up, because this was closed:",
  bo: "is held up again, because this was reopened:",
  xr: "was closed, so it no longer holds up",
  xo: "was reopened, so it holds up",
};

/** Each entry has every field, and says nothing in the ones that stayed the same. */
function changesIn(entry: Entry) {
  const fields = [
    ["title", entry.fromTitle, entry.toTitle],
    ["state", entry.fromState, entry.toState],
    ["priority", entry.fromPriority, entry.toPriority],
    ["assignee", entry.fromAssignee, entry.toAssignee],
    ["estimate", entry.fromEstimate, entry.toEstimate],
    ["project", entry.fromProject, entry.toProject],
    ["cycle", entry.fromCycle, entry.toCycle],
    ["parent", entry.fromParent, entry.toParent],
    ["dueDate", entry.fromDueDate, entry.toDueDate],
    ["team", entry.fromTeam, entry.toTeam],
  ] as const;
  const { addedLabels, removedLabels, attachment, relationChanges } = entry;
  const { archived, trashed } = entry;
  return {
    changed: fields.flatMap(([field, from, to]) =>
      from === to ? [] : [{ field, from, to }],
    ),
    ...(addedLabels.length > 0 && { addedLabels }),
    ...(removedLabels.length > 0 && { removedLabels }),
    ...(attachment && { link: attachment.title }),
    ...(relationChanges?.length && {
      relations: relationChanges.map(
        ({ identifier, type }) => `${RELATIONS[type] ?? type} ${identifier}`,
      ),
    }),
    ...(entry.updatedDescription && { descriptionChanged: true }),
    ...(archived !== null && { archived }),
    ...(trashed !== null && { deleted: trashed }),
  };
}

export async function listIssueHistory(
  client: LinearClient,
  {
    issue: id,
    limit,
    pageToken,
  }: { issue: string; limit: number; pageToken?: string },
) {
  let issue = {};
  const { nodes, ...more } = await collect(
    limit,
    async (page) => {
      const variables = { id, ...page };
      const found = await client.query(HISTORY, variables, historySchema);
      const { history, creator, ...about } = found.issue;
      issue = { ...about, createdBy: creator };
      return history;
    },
    pageToken,
  );
  return {
    issue,
    history: nodes.map((entry) => {
      const changes = changesIn(entry);
      const isEmpty =
        changes.changed.length === 0 && Object.keys(changes).length === 1;
      return {
        at: entry.createdAt,
        by: entry.actor ?? entry.botActor?.name ?? null,
        ...changes,
        ...(isEmpty && { note: "Something that this tool doesn't show." }),
      };
    }),
    ...more,
  };
}
