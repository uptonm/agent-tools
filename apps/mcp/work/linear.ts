import { linear } from "@agent-tools/linear";
import {
  isReady,
  readyIssues,
  type TaskIssue,
  taskIssue,
} from "@agent-tools/linear/tasks";
import { toolContext } from "../calls/tool-context";

// The tasks are issues in the owner's Linear, and this is the only file of
// Tasks that gets to their connection. It hands out what Tasks does there, and
// never a client, a context or a key. It doesn't ask what the calling agent may
// do in Linear: Tasks is a row of its own, and decides itself what it shows.

export type { TaskIssue };
export { isReady };

const connection = (userId: string) => toolContext(userId, linear);

/**
 * The issues that are ready in the owner's Linear, the most urgent first.
 * Throws when Linear isn't connected or can't be reached: that's never the
 * same as no tasks.
 */
export const listReady = (userId: string) => readyIssues(connection(userId));

/** One issue by its identifier or Linear's ID, with its text. Throws `not_found` when Linear has none. */
export const readIssue = (userId: string, ref: string) =>
  taskIssue(connection(userId), ref);
