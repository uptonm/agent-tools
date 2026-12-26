import { z } from "zod";
import { unexpected } from "../ask";
import type { T3CodeClient } from "../client";
import { readMachine } from "./machine";

const page = z.object({
  threads: z.array(
    z.object({
      threadId: z.string().min(1),
      projectId: z.string(),
      title: z.string(),
      status: z.enum([
        "idle",
        "preparing",
        "queued",
        "starting",
        "running",
        "waiting",
        "completed",
        "interrupted",
        "failed",
        "cancelled",
        "rolled_back",
      ]),
      latestRunId: z.string().nullable(),
      waitingForInput: z.boolean().nullish(),
      blockedOnThreadWait: z.boolean().nullish(),
      readOnly: z.boolean().nullish(),
      parentThreadId: z.string().nullish(),
      pullRequests: z
        .array(
          z.object({
            watching: z.boolean(),
            repository: z.string(),
            number: z.number().int(),
          }),
        )
        .nullish(),
      pendingBackgroundTasks: z
        .array(
          z.object({
            taskId: z.string(),
            kind: z.enum(["monitor", "command", "background_task", "subagent"]),
            awaited: z.boolean().nullish(),
          }),
        )
        .nullish(),
    }),
  ),
  total: z.number().int().nonnegative(),
  nextCursor: z.number().int().nonnegative().nullable(),
});

/** Include watches on completed threads. A shifting or incomplete list cannot prove zero. */
export async function inventory(client: T3CodeClient, environment: string) {
  if ((await readMachine(client)).id !== environment) throw unexpected();
  const found = new Map<string, z.output<typeof page>["threads"][number]>();
  let cursor = 0;
  for (;;) {
    const { threads, total, nextCursor } = await client.look(
      "t3_thread_list",
      {
        allProjects: true,
        includeSubagents: true,
        cursor,
        limit: 50,
      },
      page,
    );
    for (const thread of threads) found.set(thread.threadId, thread);
    if (nextCursor === null) {
      if (found.size !== total) throw unexpected();
      break;
    }
    if (nextCursor <= cursor || nextCursor > total || !threads.length)
      throw unexpected();
    cursor = nextCursor;
  }
  return [...found.values()].map((thread) => {
    const background = thread.pendingBackgroundTasks ?? [];
    const watches = thread.pullRequests?.filter((pr) => pr.watching) ?? [];
    const monitors = [
      ...watches.map((pr) => `PR watch ${pr.repository}#${pr.number}`),
      ...background.flatMap((task) =>
        task.kind === "subagent" ? [] : [`${task.kind} ${task.taskId}`],
      ),
    ];
    const waiting = thread.waitingForInput
      ? "Waiting for you"
      : thread.blockedOnThreadWait
        ? "Waiting for another thread"
        : watches.length
          ? "Waiting for a pull request"
          : thread.status === "waiting" ||
              background.some((task) => task.awaited)
            ? "Waiting for background work"
            : undefined;
    return {
      id: thread.threadId,
      name: thread.title,
      project: thread.projectId,
      turn: thread.latestRunId,
      running: ["running", "preparing", "starting", "queued"].includes(
        thread.status,
      ),
      waiting,
      monitors,
      readOnly: !!thread.readOnly,
      parent: thread.parentThreadId,
    };
  });
}

export async function repositoryOf(client: T3CodeClient, projectId: string) {
  const project = await client.look(
    "t3_project_read",
    { projectId },
    z.object({
      id: z.string(),
      repositoryIdentity: z.object({ canonicalKey: z.string() }).nullish(),
    }),
  );
  if (project.id !== projectId) throw unexpected();
  return project.repositoryIdentity?.canonicalKey;
}
