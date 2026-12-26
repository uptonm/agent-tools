import { createHash } from "node:crypto";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { T3CodeClient } from "../client";
import { type Level, levelsUpTo } from "../levels";
import { constrainedModel, noEntryForWorkers, noSuchModel } from "../refusals";
import { short } from "../shown";
import { readModels } from "./models";
import { findProject } from "./projects";

/** The most letters that T3 Code takes in one message. */
export const MOST_LETTERS = 120_000;

export interface NewThread {
  /** The same one again gives the same thread. */
  readonly requestId: string;
  /** The first message, exactly as it is here. */
  readonly text: string;
  /** One of `readModels`. */
  readonly model: string;
  /** How hard it thinks: one of the model's `effort.values`. With any other, or none, it's T3 Code's own default. */
  readonly effort?: string;
  /** Such as `github.com/acme/web`. Left out, the thread gets a new empty folder. */
  readonly repo?: string;
}

/** Refuses a text that a thread wouldn't get as it is here. */
export function checkText(text: string): string {
  // A provider runs those itself, such as `/logout`.
  const isCommand = text.startsWith("/");
  if (text.trim() !== text || text === "" || isCommand) {
    throw new ToolError(
      "invalid_input",
      "A text for T3 Code can't be empty, start with a slash, or start or end with a space. Nothing was sent.",
    );
  }
  if (text.length > MOST_LETTERS) {
    throw new ToolError(
      "invalid_input",
      `T3 Code takes ${MOST_LETTERS} letters at most, and this has ${text.length}. Nothing was sent.`,
    );
  }
  return text;
}

/** Stands in the title of the thread that a start made, to find it again. */
const markOf = (requestId: string) =>
  `(${createHash("sha256").update(requestId).digest("hex").slice(0, 8)})`;

function titleOf(text: string, mark: string) {
  const [firstLine = ""] = text.split("\n", 1);
  return `${short(firstLine.replace(/\s+/g, " ").trim())} ${mark}`;
}

const listSchema = z.object({
  threads: z.array(z.object({ threadId: z.string(), title: z.string() })),
  nextCursor: z.number().nullable().optional(),
});
const startedSchema = z.object({ threadId: z.string() });
const identitySchema = z.object({
  thread: z.object({
    threadId: z.string(),
    providerInstanceId: z.string(),
    model: z.string(),
  }),
  items: z.array(
    z.object({
      itemId: z.string(),
      type: z.string(),
      text: z.string().nullable(),
      nextTextOffset: z.number().optional(),
    }),
  ),
});

async function modelFor(client: T3CodeClient, id: string) {
  const slash = id.indexOf("/");
  const { models, ready, unavailable } = await readModels(
    client,
    id.slice(slash + 1),
  );
  const picked = models.find((model) => model.id === id);
  if (picked) return picked;
  if (unavailable.includes(id)) throw constrainedModel();
  throw ready.includes(id.slice(0, slash))
    ? noSuchModel()
    : noEntryForWorkers();
}

type Launch = (create: () => Promise<string>) => Promise<string>;
const readLaunch = (client: T3CodeClient, input: Record<string, unknown>) =>
  client.look(
    "t3_thread_read",
    { ...input, maxCharsPerItem: 20_000 },
    identitySchema,
  );

const differentLaunch = () =>
  new ToolError(
    "upstream",
    "The matching T3 Code thread doesn't identify this worker's launch.",
  );

const launchesWithMark = (client: T3CodeClient, mark: string) =>
  client.look(
    "t3_thread_list",
    { allProjects: true, titleContains: mark, limit: 2 },
    listSchema,
  );

/** Looks up a launch by its request without starting anything. */
export async function findStartedThread(
  client: T3CodeClient,
  job: Pick<NewThread, "requestId" | "text" | "model">,
) {
  const mark = markOf(job.requestId);
  const { threads, nextCursor } = await launchesWithMark(client, mark);
  if (threads.length > 1 || nextCursor != null) {
    throw new ToolError(
      "upstream",
      "More than one T3 Code thread matches this launch.",
    );
  }
  const [found] = threads;
  if (!found) return undefined;
  if (found.title !== titleOf(job.text, mark)) throw differentLaunch();
  const { threadId } = found;
  const [{ thread, items }, picked] = await Promise.all([
    readLaunch(client, { threadId, afterPosition: -1, limit: 1 }),
    modelFor(client, job.model),
  ]).catch(() => {
    throw differentLaunch();
  });
  if (
    thread.threadId !== threadId ||
    thread.providerInstanceId !== picked.provider ||
    thread.model !== picked.model
  )
    throw differentLaunch();
  let [first]: z.output<typeof identitySchema>["items"] = items;
  if (first?.type !== "user_message" || first.text === null)
    throw differentLaunch();
  const { itemId } = first;
  let offset = 0;
  // The marker locates the candidate. Check the original message as well:
  // another launch can have the same marker or a user can copy its title.
  for (;;) {
    const text: string | null = first.text;
    const nextTextOffset: number | undefined = first.nextTextOffset;
    if (text === null || !job.text.startsWith(text, offset))
      throw differentLaunch();
    offset += text.length;
    if (nextTextOffset === undefined) break;
    if (
      text.length === 0 ||
      nextTextOffset !== offset ||
      offset >= job.text.length
    )
      throw differentLaunch();
    [first] = (
      await readLaunch(client, { threadId, itemId, textOffset: offset }).catch(
        () => {
          throw differentLaunch();
        },
      )
    ).items;
    if (first?.itemId !== itemId || first.type !== "user_message")
      throw differentLaunch();
  }
  if (offset !== job.text.length) throw differentLaunch();
  return threadId;
}

/**
 * Starts a thread, unless this start has made one already. T3 Code itself also
 * knows a request again, but only one that came with the same sign-in, and it
 * takes a new one every 30 days. So this looks for the thread first.
 */
export async function startThread(
  client: T3CodeClient,
  job: NewThread,
  {
    launch,
    recover = launch,
    beforePrepare,
    maxLevel,
  }: {
    launch: Launch;
    recover?: Launch;
    beforePrepare?: () => Promise<void>;
    maxLevel?: Level;
  },
): Promise<string> {
  const { requestId, text, model: id, effort = "", repo } = job;
  const message = checkText(text);
  const mark = markOf(requestId);
  const found = await findStartedThread(client, job);
  if (found) return recover(async () => found);
  await beforePrepare?.();

  // The provider's name comes before the first slash, and a model's can have more.
  const picked = await modelFor(client, id);
  const { provider, model, level } = picked;
  const runtimeMode =
    maxLevel && !levelsUpTo(maxLevel).includes(level) ? maxLevel : level;
  const { option, values } = picked.effort;
  // Without a branch, T3 Code takes the project's default one at its host.
  const place = repo
    ? {
        projectId: await findProject(client, repo),
        workspaceStrategy: { type: "worktree", startFromOrigin: true },
      }
    : { scratch: true };
  return launch(async () => {
    // Another look may have launched this request while we prepared. Its
    // sign-in can differ, so the runner's request deduplication isn't enough.
    const { threads, nextCursor } = await launchesWithMark(client, mark);
    if (threads.length > 0 || nextCursor != null) {
      throw new ToolError(
        "upstream",
        "A thread may already exist for this launch. The next look will verify it.",
      );
    }
    const { threadId } = await client.change(
      "t3_thread_launch",
      {
        ...{ title: titleOf(message, mark), message, ...place },
        modelSelection: {
          ...{ instanceId: provider, model },
          ...(values.includes(effort) && { options: { [option]: effort } }),
        },
        ...{ runtimeMode, interactionMode: "default" },
        clientRequestId: requestId,
      },
      startedSchema,
    );
    return threadId;
  });
}
