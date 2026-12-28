import { describeChanges, type Plan, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";
import type { LinearContext } from "../connect";
import { collect, pageOf } from "../pages";
import { save } from "./save";

const personSchema = z.object({
  id: z.string(),
  name: z.string(),
  displayName: z.string(),
});

const COMMENTS = `
  query Comments($id: String!, $first: Int!, $after: String) {
    issue(id: $id) {
      identifier title
      comments(first: $first, after: $after) {
        nodes {
          id body url createdAt editedAt resolvedAt
          parent { id }
          user { id name displayName }
          externalUser { name }
          botActor { name }
        }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const commentSchema = z.object({
  id: z.string(),
  body: z.string(),
  url: z.string(),
  createdAt: z.string(),
  editedAt: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  parent: z.object({ id: z.string() }).nullable(),
  user: personSchema.nullable(),
  externalUser: z.object({ name: z.string() }).nullable(),
  botActor: z.object({ name: z.string().nullable() }).nullable(),
});

const commentsSchema = z.object({
  issue: z.object({
    identifier: z.string(),
    title: z.string(),
    comments: pageOf(commentSchema),
  }),
});

export async function listComments(
  client: LinearClient,
  {
    issue: id,
    limit,
    pageToken,
  }: { issue: string; limit: number; pageToken?: string },
) {
  let issue = { identifier: "", title: "" };
  const { nodes, ...more } = await collect(
    limit,
    async (page) => {
      const variables = { id, ...page };
      const found = await client.query(COMMENTS, variables, commentsSchema);
      const { comments, ...about } = found.issue;
      issue = about;
      return comments;
    },
    pageToken,
  );
  return {
    issue,
    comments: nodes.map(
      ({ parent, user, externalUser, botActor, ...comment }) => ({
        ...comment,
        author:
          (user && (user.displayName || user.name)) ??
          externalUser?.name ??
          botActor?.name ??
          null,
        replyTo: parent?.id ?? null,
      }),
    ),
    ...more,
  };
}

const COMMENT = `
  query Comment($id: String!) {
    viewer { id }
    comment(id: $id) {
      id body
      issue { id identifier title }
      parent { id }
      user { id name displayName }
    }
  }
`;

const oneSchema = z.object({
  viewer: z.object({ id: z.string() }),
  comment: z.object({
    id: z.string(),
    body: z.string(),
    /** Null for one on a document or a project. */
    issue: z
      .object({ id: z.string(), identifier: z.string(), title: z.string() })
      .nullable(),
    parent: z.object({ id: z.string() }).nullable(),
    user: personSchema.nullable(),
  }),
});

const CREATE_COMMENT = `
  mutation CreateComment($input: CommentCreateInput!) {
    commentCreate(input: $input) {
      success
      comment { id url issue { identifier } }
    }
  }
`;

const createdSchema = z.object({
  comment: z.object({
    id: z.string(),
    url: z.url(),
    issue: z.object({ identifier: z.string() }),
  }),
});

interface NewComment {
  id?: string | undefined;
  issue: string;
  body: string;
  replyTo?: string;
}

/** Linear keeps one level of answers, so one to an answer goes under the comment at its top. */
export async function findThread(
  client: LinearClient,
  { issue, replyTo }: Pick<NewComment, "issue" | "replyTo">,
): Promise<string | undefined> {
  if (replyTo === undefined) return undefined;
  const { comment } = await client.query(COMMENT, { id: replyTo }, oneSchema);
  if (![comment.issue?.id, comment.issue?.identifier].includes(issue)) {
    throw new ToolError("not_found", `${issue} has no such comment.`);
  }
  return comment.parent?.id ?? comment.id;
}

export async function commentOnIssue(
  client: LinearClient,
  { id, issue: issueId, body, replyTo }: NewComment,
) {
  const parentId = await findThread(client, { issue: issueId, replyTo });
  return createComment(client, { id, issue: issueId, body, parentId });
}

export async function createComment(
  client: LinearClient,
  {
    id,
    issue: issueId,
    body,
    parentId,
  }: Omit<NewComment, "replyTo"> & {
    parentId?: string | undefined;
  },
) {
  const { comment } = await save(client, {
    document: CREATE_COMMENT,
    field: "commentCreate",
    variables: { input: { id, issueId, body, parentId } },
    result: createdSchema,
    toDo: "save the comment",
  });
  const { issue, ...saved } = comment;
  return { comment: saved, issue };
}

const UPDATE_COMMENT = `
  mutation UpdateComment($id: String!, $input: CommentUpdateInput!) {
    commentUpdate(id: $id, input: $input) {
      success
      comment { id url }
    }
  }
`;

export async function readComment(client: LinearClient, id: string) {
  const { viewer, comment } = await client.query(COMMENT, { id }, oneSchema);
  return { ...comment, editable: comment.user?.id === viewer.id };
}

export async function updateComment(
  client: LinearClient,
  id: string,
  body: string,
) {
  const { comment } = await save(client, {
    document: UPDATE_COMMENT,
    field: "commentUpdate",
    variables: { id, input: { body } },
    result: z.object({ comment: z.object({ id: z.string(), url: z.url() }) }),
    toDo: "change the comment",
  });
  return { comment };
}

export async function planCommentUpdate(
  { client }: LinearContext,
  { comment: id, body }: { comment: string; body: string },
): Promise<Plan> {
  const comment = await readComment(client, id);
  const { issue, user } = comment;
  if (!comment.editable) {
    throw new ToolError(
      "invalid_input",
      `${user ? user.displayName || user.name : "Somebody else"} wrote that comment. Only its author can change it.`,
    );
  }
  const place = issue
    ? `on ${issue.identifier} "${issue.title}"`
    : "that isn't on an issue";
  return {
    description: [
      `A comment ${place}.`,
      ...describeChanges([{ name: "Text", before: comment.body, after: body }]),
    ].join("\n"),
    apply: () => updateComment(client, comment.id, body),
  };
}
