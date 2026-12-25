import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { T3CodeClient } from "../client";
import type { Level } from "../levels";
import { short } from "../shown";
import { formOf } from "./result";

/**
 * Starting a thread. It's sent once, and never again by itself.
 *
 * T3 Code knows a start again by its request ID and the sign-in together. Sent
 * again with both the same, it returns the thread that's there already, and
 * drops whatever else is in it, also another text. With another sign-in it
 * starts a second thread. So whoever saves a start saves the text and the
 * sign-in with it, and never uses its request ID for anything else.
 *
 * When a start got lost and is sent again, a refusal is only about the second
 * one. It never means that the first one didn't start a thread.
 */

/** The most letters that T3 Code takes in one message. */
const MOST_LETTERS = 120_000;

/** What a thread works with. All of it is what the owner picked. */
export interface Choice {
  readonly provider: string;
  readonly model: string;
  readonly options: readonly {
    readonly id: string;
    readonly value: string | boolean;
  }[];
  readonly level: Level;
}

export interface NewThread {
  /** Made and saved before this is sent. */
  readonly requestId: string;
  readonly title: string;
  /** The first message, exactly as the owner saw it. */
  readonly text: string;
  readonly choice: Choice;
  /**
   * Where it works. With `ownCopy`, in a worktree of its own from what's on the
   * project's default branch at its host. Without a project, in a new empty
   * folder.
   */
  readonly project?: { readonly id: string; readonly ownCopy: boolean };
  /**
   * What it has to hand back as data. T3 Code adds to the text how to do that,
   * so the owner has to see that, too.
   */
  readonly result?: z.ZodType;
}

export interface StartedThread {
  readonly id: string;
  /** Its first run, for reading the result. */
  readonly run: string | undefined;
  /** What it really started with. After sending a start again, that's what the first one said. */
  readonly provider: string;
  readonly model: string;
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

const startedSchema = z.object({
  threadId: z.string(),
  runId: z.string().nullable(),
  modelSelection: z.object({ instanceId: z.string(), model: z.string() }),
});

export async function startThread(
  client: T3CodeClient,
  { requestId, title, text, choice, project, result }: NewThread,
): Promise<StartedThread> {
  const { provider, model, options, level } = choice;
  // Without a branch, T3 Code takes the project's default one at its host, as
  // the project's folder knows it. A folder that never heard of it, such as one
  // that wasn't cloned, gives the branch that's checked out there.
  const strategy = project?.ownCopy
    ? { type: "worktree", startFromOrigin: true }
    : { type: "root" };
  const started = await client.change(
    "t3_thread_launch",
    {
      title: short(title.replace(/\s+/g, " ").trim()),
      message: checkText(text),
      modelSelection: {
        ...{ instanceId: provider, model },
        // The form that T3 Code announces. It takes a list as well today, and
        // says so nowhere.
        options: Object.fromEntries(
          options.map(({ id, value }) => [id, value]),
        ),
      },
      runtimeMode: level,
      interactionMode: "default",
      clientRequestId: requestId,
      ...(project
        ? { projectId: project.id, workspaceStrategy: strategy }
        : { scratch: true }),
      ...(result && { outputSchema: formOf(result) }),
    },
    startedSchema,
    level,
  );
  return {
    id: started.threadId,
    run: started.runId ?? undefined,
    provider: started.modelSelection.instanceId,
    model: started.modelSelection.model,
  };
}

const listSchema = z.object({
  threads: z.array(z.object({ threadId: z.string() })),
});

/**
 * Looks for the thread of a start whose answer got lost, and starts nothing.
 * Undefined doesn't mean that there's none: T3 Code may still be at it, and it
 * doesn't list a thread that somebody has archived.
 */
export async function findStarted(
  client: T3CodeClient,
  requestId: string,
): Promise<Pick<StartedThread, "id"> | undefined> {
  const { threads } = await client.look(
    "t3_thread_list",
    { allProjects: true, clientRequestId: requestId },
    listSchema,
  );
  const [found] = threads;
  return found && { id: found.threadId };
}
