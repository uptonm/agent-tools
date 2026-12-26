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
const MOST_LETTERS = 120_000;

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
  threads: z.array(z.object({ threadId: z.string() })),
});
const startedSchema = z.object({ threadId: z.string() });

/** Looks for the original launch without starting a replacement. */
export async function findStartedThread(
  client: T3CodeClient,
  requestId: string,
) {
  const { threads } = await client.look(
    "t3_thread_list",
    { allProjects: true, titleContains: markOf(requestId) },
    listSchema,
  );
  return threads[0]?.threadId;
}

/**
 * Starts a thread, unless this start has made one already. T3 Code itself also
 * knows a request again, but only one that came with the same sign-in, and it
 * takes a new one every 30 days. So this looks for the thread first.
 */
export async function startThread(
  client: T3CodeClient,
  { requestId, text, model: id, effort = "", repo }: NewThread,
  dispatch?: {
    readonly beforePrepare: () => Promise<void>;
    readonly launch: (
      send: () => Promise<{ threadId: string }>,
    ) => Promise<{ threadId: string }>;
    readonly maxLevel: Level | undefined;
  },
): Promise<string> {
  const message = checkText(text);
  const mark = markOf(requestId);
  const found = await findStartedThread(client, requestId);
  if (found) return found;
  await dispatch?.beforePrepare();

  // The provider's name comes before the first slash, and a model's can have more.
  const slash = id.indexOf("/");
  const { models, ready, unavailable } = await readModels(
    client,
    id.slice(slash + 1),
  );
  const picked = models.find((model) => model.id === id);
  if (!picked) {
    if (unavailable.includes(id)) throw constrainedModel();
    throw ready.includes(id.slice(0, slash))
      ? noSuchModel()
      : noEntryForWorkers();
  }
  const { provider, model, level } = picked;
  const maxLevel = dispatch?.maxLevel;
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
  const launch = () =>
    client.change(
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
  const { threadId } = await (dispatch ? dispatch.launch(launch) : launch());
  return threadId;
}
