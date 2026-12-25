import { linear } from "@agent-tools/linear";
import {
  type Epic,
  epicIssues,
  isReady,
  linkToTask,
  moveTask,
  newTaskIssue,
  readyIssues,
  relateTasks,
  type StateType,
  type TaskIssue,
  taskIssue,
} from "@agent-tools/linear/tasks";
import { toolContext } from "../calls/tool-context";

// The tasks are issues in the owner's Linear, and this is the only file of
// Tasks that gets to their connection. It hands out what Tasks does there, and
// never a client, a context or a key. It doesn't ask what the calling agent may
// do in Linear: Tasks is a row of its own, and decides itself what it shows.

export type { Epic, TaskIssue };
export { isReady };

/** An issue with its text. */
export type TaskText = Awaited<ReturnType<typeof taskIssue>>;

const connection = (userId: string) => toolContext(userId, linear);

/**
 * The issues that are ready in the owner's Linear, the most urgent first.
 * Throws when Linear isn't connected or can't be reached: that's never the
 * same as no tasks.
 */
export const listReady = (userId: string) => readyIssues(connection(userId));

/** The projects that are still open, each with its issues. Throws like `listReady`. */
export const listEpics = (userId: string) => epicIssues(connection(userId));

/** One issue by its identifier or Linear's ID, with its text. Throws `not_found` when Linear has none. */
export const readIssue = (userId: string, ref: string) =>
  taskIssue(connection(userId), ref);

const move = (from: StateType, to: StateType) => (userId: string, id: string) =>
  moveTask(connection(userId), id, { from, to });

// Each returns false, and changes nothing, when the issue isn't where it's
// moved from. Then somebody changed it in Linear, and that counts.

/** Somebody holds it now. */
export const start = move("unstarted", "started");
/** It's ready again for whoever comes next. */
export const putBack = move("started", "unstarted");
/** Its holder says that it's done. */
export const complete = move("started", "completed");
/** The owner dropped it. */
export const drop = move("unstarted", "canceled");
/** The owner dropped a task that waited for their yes, wherever it was. False when it isn't in that kind of state any more. */
export const cancel = (userId: string, id: string, from: StateType) =>
  moveTask(connection(userId), id, { from, to: "canceled" });

/** The owner said yes to a task that an agent added. */
export const makeReady = move("backlog", "unstarted");

/** Puts a link on an issue. Twice is the same as once. */
export const addLink = (userId: string, issueId: string, url: string) =>
  linkToTask(connection(userId), issueId, url);

/** Where a new issue goes: where no agent sees it, or to what's ready. */
export type Place = "backlog" | "unstarted";

/**
 * Makes an issue under an ID of our own, so that what Tasks knows about it can
 * be saved before Linear has it. Without a team, it's the default team of the
 * owner's Linear connection.
 */
export const addIssue = (
  userId: string,
  issue: {
    id: string;
    title: string;
    description: string;
    team: string | undefined;
    place: Place;
    parentId?: string;
  },
) => newTaskIssue(connection(userId), issue);

/** Says that the first one has to be done before the second, or only that the second came from the first. */
export const relate = (
  userId: string,
  issueId: string,
  otherId: string,
  how: "blocks" | "related",
) => relateTasks(connection(userId), issueId, otherId, how);
