import { describeChanges, type Plan, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import type { LinearContext } from "../connect";
import { collect, EVERYTHING, pageOf } from "../pages";
import { isUuid, pickOne } from "./find/pick-one";
import { findProject } from "./find/project";
import { findTeam } from "./find/team";
import { readIssueNow } from "./issue-now";
import { save } from "./save";

const DOCUMENT_ROW = `
  id title url updatedAt
  project { name }
  issue { identifier }
  team { key }
  updatedBy { name displayName }
`;

const rowSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string(),
  updatedAt: z.string(),
  project: z.object({ name: z.string() }).nullable(),
  issue: z.object({ identifier: z.string() }).nullable(),
  team: z.object({ key: z.string() }).nullable(),
  updatedBy: z.object({ name: z.string(), displayName: z.string() }).nullable(),
});

const toRow = (document: z.output<typeof rowSchema>) => {
  const { project, issue, team, updatedBy, ...row } = rowSchema.parse(document);
  return {
    ...row,
    updatedBy: updatedBy && (updatedBy.displayName || updatedBy.name),
    project: project?.name ?? null,
    issue: issue?.identifier ?? null,
    team: team?.key ?? null,
  };
};

const DOCUMENTS = `
  query Documents($filter: DocumentFilter, $first: Int!, $after: String) {
    documents(filter: $filter, first: $first, after: $after, orderBy: updatedAt) {
      nodes { ${DOCUMENT_ROW} }
      pageInfo { hasNextPage endCursor }
    }
  }
`;

const readDocuments = (
  client: LinearClient,
  limit: number,
  filter: object,
  pageToken?: string,
) =>
  collect(
    limit,
    async (page) => {
      const schema = z.object({ documents: pageOf(rowSchema) });
      const variables = { filter, ...page };
      return (await client.query(DOCUMENTS, variables, schema)).documents;
    },
    pageToken,
  );

interface Asked {
  query?: string;
  project?: string;
  limit: number;
  pageToken?: string;
}

export async function listDocuments(
  client: LinearClient,
  { query, project: projectRef, limit, pageToken }: Asked,
) {
  const project =
    projectRef === undefined
      ? undefined
      : await findProject(client, projectRef);
  const filter = {
    ...(project && { project: { id: { eq: project.id } } }),
    ...(query && { title: { containsIgnoreCase: query } }),
  };
  const { nodes, ...more } = await readDocuments(
    client,
    limit,
    filter,
    pageToken,
  );
  return { documents: nodes.map(toRow), ...more };
}

const DOCUMENT = `
  query Document($id: String!) {
    document(id: $id) { ${DOCUMENT_ROW} content trashed }
  }
`;

const documentSchema = z.object({
  document: rowSchema.extend({
    content: z.string().nullable(),
    trashed: z.boolean().nullable(),
  }),
});

/** By its ID or exact title. */
async function readDocument(client: LinearClient, ref: string) {
  let id = ref;
  if (!isUuid(ref)) {
    const filter = { title: { eqIgnoreCase: ref } };
    const { nodes } = await readDocuments(client, EVERYTHING, filter);
    ({ id } = pickOne(
      "document",
      ref,
      nodes,
      (document) => `${document.title} (${document.id})`,
    ));
  }
  return (await client.query(DOCUMENT, { id }, documentSchema)).document;
}

export async function getDocument(client: LinearClient, ref: string) {
  const document = await readDocument(client, ref);
  return { document: { ...toRow(document), content: document.content } };
}

const savedSchema = z.object({
  document: z.object({ id: z.string(), title: z.string(), url: z.string() }),
});

const CREATE_DOCUMENT = `
  mutation CreateDocument($input: DocumentCreateInput!) {
    documentCreate(input: $input) {
      success
      document { id title url }
    }
  }
`;

interface NewDocument {
  title: string;
  content?: string;
  project?: string;
  issue?: string;
  team?: string;
}

/** Linear puts a document in one place. */
async function findPlace(client: LinearClient, place: NewDocument) {
  const { project, issue, team } = place;
  if (project !== undefined) {
    return { projectId: (await findProject(client, project)).id };
  }
  if (issue !== undefined) {
    return { issueId: (await readIssueNow(client, issue)).id };
  }
  if (team !== undefined) return { teamId: (await findTeam(client, team)).id };
  throw new ToolError(
    "invalid_input",
    "Send the project, issue or team that the document belongs to.",
  );
}

export async function createDocument(
  client: LinearClient,
  document: NewDocument,
) {
  const { title, content } = document;
  const place = await findPlace(client, document);
  return save(client, {
    document: CREATE_DOCUMENT,
    field: "documentCreate",
    variables: { input: { title, content, ...place } },
    result: savedSchema,
    toDo: "create the document",
  }).then(({ document }) => ({ document }));
}

type DocumentNow = Awaited<ReturnType<typeof readDocument>>;

function describeDocument(document: DocumentNow): string {
  const { project, issue, team } = toRow(document);
  const place = project
    ? ` in the project "${project}"`
    : issue
      ? ` of ${issue}`
      : team
        ? ` of the team ${team}`
        : "";
  return `The document "${document.title}"${place}`;
}

const UPDATE_DOCUMENT = `
  mutation UpdateDocument($id: String!, $input: DocumentUpdateInput!) {
    documentUpdate(id: $id, input: $input) {
      success
      document { id title url }
    }
  }
`;

interface DocumentChanges {
  document: string;
  title?: string;
  content?: string;
}

export async function planDocumentUpdate(
  { client }: LinearContext,
  { document: ref, title, content }: DocumentChanges,
): Promise<Plan> {
  const document = await readDocument(client, ref);
  const differences = describeChanges([
    { name: "Title", before: document.title, after: title },
    { name: "Text", before: document.content, after: content },
  ]);
  return {
    description: [
      describeDocument(document),
      ...(differences.length > 0 ? differences : ["It's already like that."]),
    ].join("\n"),
    async apply() {
      const saved = await save(client, {
        document: UPDATE_DOCUMENT,
        field: "documentUpdate",
        variables: { id: document.id, input: { title, content } },
        result: savedSchema,
        toDo: "update the document",
      });
      return { document: saved.document };
    },
  };
}

const DELETE_DOCUMENT = `
  mutation DeleteDocument($id: String!) { documentDelete(id: $id) { success } }
`;

export async function planDocumentDeletion(
  { client }: LinearContext,
  { document: ref }: { document: string },
): Promise<Plan> {
  const document = await readDocument(client, ref);
  return {
    description: `Would delete this, with the documents under it. Linear keeps them in its trash for a while.\n${describeDocument(document)}\n${document.content ?? "(empty)"}`,
    async apply() {
      await save(client, {
        document: DELETE_DOCUMENT,
        field: "documentDelete",
        variables: { id: document.id },
        result: z.object({}),
        toDo: "delete the document",
      });
      return { deleted: { id: document.id, title: document.title } };
    },
  };
}
