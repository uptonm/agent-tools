import { InlineAlert } from "@agent-tools/design-kit";
import { commentsPage } from "../../../../queue/comments";
import { MOST_TEXT } from "../../../../queue/text";
import { ago } from "../../../../server/time";
import { Address, Name, UntrustedMarkdown } from "../../../untrusted";
import styles from "./page.module.css";

type Comment = Awaited<ReturnType<typeof commentsPage>>["comments"][number];

function CommentText({ comment }: { comment: Comment }) {
  const { attribution, author, body, createdAt, editedAt } = comment;
  const when = new Date(createdAt);
  return (
    <>
      <div className={styles.commentByline}>
        <Name text={attribution?.name ?? author ?? "Unknown author"} isWhole />
        {attribution && (
          <>
            <Address text={attribution.agentId} isWhole />
            <span>
              {attribution.role === "worker"
                ? "Queue worker"
                : "On behalf of the owner"}
            </span>
          </>
        )}
        <time dateTime={createdAt} title={when.toUTCString()}>
          {ago(when)}
        </time>
        {editedAt && <span>Edited</span>}
      </div>
      <UntrustedMarkdown text={body.slice(0, MOST_TEXT)} />
      {body.length > MOST_TEXT && (
        <p className={styles.help}>
          Open the task in Linear to read the full comment.
        </p>
      )}
    </>
  );
}

export function CommentThread({ comments }: { comments: readonly Comment[] }) {
  const oldestFirst = [...comments].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const rootIds = new Set(
    oldestFirst.filter(({ replyTo }) => !replyTo).map(({ id }) => id),
  );
  const roots: Comment[] = [];
  const replies = new Map<string, Comment[]>();
  for (const comment of oldestFirst) {
    if (!comment.replyTo || !rootIds.has(comment.replyTo)) {
      roots.push(comment);
      continue;
    }
    const thread = replies.get(comment.replyTo) ?? [];
    thread.push(comment);
    replies.set(comment.replyTo, thread);
  }
  return (
    <ul className={styles.commentThread}>
      {roots.map((comment) => (
        <li key={comment.id}>
          <CommentText comment={comment} />
          {replies.has(comment.id) && (
            <ul className={styles.commentReplies}>
              {replies.get(comment.id)?.map((reply) => (
                <li key={reply.id}>
                  <CommentText comment={reply} />
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

async function threadOf(userId: string, issue: string) {
  const comments: Comment[] = [];
  let pageToken: string | undefined;
  const seen = new Set<string>();
  do {
    const page = await commentsPage(userId, issue, 50, pageToken);
    comments.push(...page.comments);
    pageToken = page.nextPageToken;
    if (page.interrupted || (pageToken && seen.has(pageToken))) {
      return { comments, incomplete: true };
    }
    if (pageToken) seen.add(pageToken);
  } while (pageToken);
  return { comments, incomplete: false };
}

export async function TaskComments({
  userId,
  issue,
}: {
  userId: string;
  issue: string;
}) {
  const thread = await threadOf(userId, issue).catch(() => undefined);
  return (
    <section className={styles.comments}>
      <h2>Comments</h2>
      {thread?.comments.length ? (
        <CommentThread comments={thread.comments} />
      ) : thread && !thread.incomplete ? (
        <p className={styles.help}>No comments yet.</p>
      ) : null}
      {(!thread || thread.incomplete) && (
        <InlineAlert tone="warning">
          Linear couldn’t load the full comment thread.
        </InlineAlert>
      )}
    </section>
  );
}
