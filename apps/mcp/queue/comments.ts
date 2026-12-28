import { randomUUID } from "node:crypto";
import {
  definePlannedTool,
  defineTool,
  type ToolContext,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { agentIdentity } from "../db/agent-profiles";
import { findRun } from "../db/queue";
import { attributedComment, commentByline } from "./comment-attribution";
import {
  addIssueComment,
  commentIssue,
  editIssueComment,
  issueComment,
  issueComments,
  issueCommentThread,
} from "./linear";
import { stamp } from "./text";
import { ADD_COMMENT, EDIT_COMMENT, LIST_COMMENTS } from "./tool-names";

const target = {
  task: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .describe("The task's Linear number or ID."),
  run: z
    .uuid()
    .optional()
    .describe("The ID of your own active queue run. Required for a CLI agent."),
};
const body = z
  .string()
  .max(8000)
  .refine((text) => text.trim() !== "", {
    message: "Write a comment in Markdown.",
  })
  .describe("The comment in Markdown.");

async function commentTarget(
  userId: string,
  caller: ToolContext["calledBy"],
  { task, run }: z.output<z.ZodObject<typeof target>>,
) {
  if (!caller || !("agentId" in caller)) {
    throw new ToolError(
      "not_allowed",
      "Use an agent sign-in to call task comment tools.",
    );
  }
  const { agentId } = caller;
  // A CLI token can also be used over MCP. Keep its scope tied to the sign-in.
  if (caller.onMachine || run !== undefined) {
    const ownRun =
      caller.onMachine && run && (await findRun(userId, run, agentId));
    if (!ownRun || !["works", "asks"].includes(ownRun.state)) {
      throw new ToolError(
        "not_allowed",
        "Use the ID of your own active queue run.",
      );
    }
    if (task !== ownRun.issueId && task !== ownRun.task) {
      throw new ToolError(
        "not_allowed",
        "You can only use task comments on your run's task.",
      );
    }
    return {
      id: ownRun.issueId,
      identifier: ownRun.task,
      agentId,
      run: ownRun.id,
    };
  }
  return { ...(await commentIssue(userId, task)), agentId, run: undefined };
}

export async function commentsPage(
  userId: string,
  issue: string,
  limit: number,
  pageToken?: string,
) {
  const result = await issueComments(userId, {
    issue,
    limit,
    ...(pageToken !== undefined && { pageToken }),
  });
  return {
    ...result,
    comments: result.comments.map((comment) => {
      const decoded = attributedComment(userId, issue, comment);
      return {
        ...comment,
        body: decoded.body,
        attribution: decoded.author && {
          agentId: decoded.author.agentId,
          name: decoded.author.name,
          role: decoded.author.run ? "worker" : "proxy",
        },
        version: stamp(comment.body),
      };
    }),
  };
}

const listInput = z.strictObject({
  ...target,
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe("How many comments to read. Defaults to 20."),
  pageToken: z
    .string()
    .max(2048)
    .optional()
    .describe("The nextPageToken from the previous page."),
});

async function list(
  { limit = 20, pageToken, ...input }: z.output<typeof listInput>,
  { userId, calledBy }: Pick<ToolContext, "userId" | "calledBy">,
) {
  const { id } = await commentTarget(userId, calledBy, input);
  return commentsPage(userId, id, limit, pageToken);
}

export const taskCommentsAnswer = (
  _tool: string,
  input: unknown,
  {
    userId,
    agentId,
    onMachine,
  }: {
    userId: string;
    agentId?: string | undefined;
    onMachine?: true | undefined;
  },
) =>
  list(listInput.parse(input), {
    userId,
    calledBy: agentId
      ? { agentId, ...(onMachine && { onMachine }) }
      : undefined,
  });

const listCommentsTool = defineTool({
  name: LIST_COMMENTS,
  description:
    "Read a task's Linear comments and replies, with their authors and edit versions. CLI agents supply their own queue run ID.",
  effect: "read",
  startsOff: true,
  input: listInput,
  run: list,
});

const useContext = async (context: ToolContext) => context;

const addCommentTool = definePlannedTool(
  {
    name: ADD_COMMENT,
    description:
      "Post a Markdown comment to a task in Linear. Supply replyTo to reply in an existing thread. CLI agents supply their own queue run ID. Needs confirm: true.",
    effect: "write",
    startsOff: true,
    careful: "Posts in Linear",
    input: z.strictObject({
      ...target,
      body,
      replyTo: z.uuid().optional().describe("The comment ID to reply to."),
    }),
    privateInputs: ["body"],
    action: ({ task }) => `post a comment on ${task} in Linear`,
    async plan({ body, replyTo, ...input }, { userId, calledBy }) {
      const task = await commentTarget(userId, calledBy, input);
      const [parentId, identity] = await Promise.all([
        issueCommentThread(userId, {
          issue: task.id,
          ...(replyTo && { replyTo }),
        }),
        agentIdentity(userId, task.agentId),
      ]);
      const author = {
        agentId: task.agentId,
        name: identity?.name ?? task.agentId,
        run: task.run,
      };
      const destination = parentId
        ? `Reply in comment thread ${parentId}`
        : "New comment";
      const id = randomUUID();
      return {
        description: `${destination} on ${task.identifier} (${task.id})\n\n${body}`,
        apply: () =>
          addIssueComment(userId, {
            id,
            issue: task.id,
            body: commentByline(userId, task.id, id, author) + body,
            parentId,
          }),
      };
    },
  },
  useContext,
);

const editCommentTool = definePlannedTool(
  {
    name: EDIT_COMMENT,
    description:
      "Replace your own task comment in Linear. Read its current version with tasks_list_comments first. CLI agents supply the run that posted it. Needs confirm: true.",
    effect: "destructive",
    startsOff: true,
    careful: "Edits in Linear",
    input: z.strictObject({
      ...target,
      comment: z.uuid().describe("The ID of your comment."),
      version: z
        .string()
        .regex(/^[\w-]{43}$/)
        .describe("The current version from tasks_list_comments."),
      body,
    }),
    privateInputs: ["body"],
    action: ({ task }) => `edit your comment on ${task} in Linear`,
    async plan({ comment: id, version, body, ...input }, { userId, calledBy }) {
      const task = await commentTarget(userId, calledBy, input);
      const comment = await issueComment(userId, id);
      const decoded = attributedComment(userId, task.id, comment);
      if (
        !comment.editable ||
        comment.issue?.id !== task.id ||
        decoded.author?.agentId !== task.agentId ||
        decoded.author.run !== task.run ||
        !decoded.byline
      ) {
        throw new ToolError(
          "not_allowed",
          "You can only edit a comment you posted here on this task.",
        );
      }
      if (stamp(comment.body) !== version) {
        throw new ToolError(
          "invalid_input",
          "The comment changed. Read it again before editing.",
        );
      }
      const editedBody = decoded.byline + body;
      return {
        description: `Replace comment ${id} on ${task.identifier} (${task.id}) with:\n\n${body}`,
        apply: () => editIssueComment(userId, id, editedBody),
      };
    },
  },
  useContext,
);

export const commentTools = [listCommentsTool, addCommentTool, editCommentTool];
