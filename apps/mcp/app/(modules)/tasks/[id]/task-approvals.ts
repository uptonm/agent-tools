import { z } from "zod";
import { titleShown } from "../../../../calls/run-tool";
import { taskRequests } from "../../../../db/approvals";
import { statusOf, taskDecisions } from "../../../../decisions/look";
import {
  FAILED_TWICE,
  MERGE_YOURSELF,
  PLAN_PAUSED,
  READ_TWICE,
  RUN_ASKS,
  START_PLAN,
  TASK_PAUSED,
} from "../../../../queue/runs";

const titles: Record<string, string> = {
  [RUN_ASKS]: "Clarification requested by worker",
  [READ_TWICE]: "Reviewers need a decision",
  [MERGE_YOURSELF]: "Review and merge the pull request",
  [PLAN_PAUSED]: "Resume the paused plan",
  [FAILED_TWICE]: "Review two failed attempts",
  [TASK_PAUSED]: "Release the paused task",
  [START_PLAN]: "Approve the project plan",
};
const snapshot = z.object({
  details: z.object({ tasks: z.array(z.object({ task: z.string() })) }),
});

type Request = {
  id: string;
  runId: string | null;
  createdAt: Date;
  title: string;
  summary?: string | undefined;
  status: string;
  open: boolean;
  paused?: boolean;
};

const question = z.object({
  details: z.object({ tries: z.array(z.object({ words: z.string() })) }),
});

/** Never render tool inputs or the contents of a plan snapshot here.
 * Plans record issue numbers at answer time. */
export async function taskApprovals(
  userId: string,
  task: { id: string; identifier: string; plan?: string | undefined },
  needsPlanApproval: boolean,
  current?:
    | { id: string; question?: string | null; lastWords: string | null }
    | undefined,
) {
  const kinds = {
    run: [RUN_ASKS, READ_TWICE, MERGE_YOURSELF, PLAN_PAUSED],
    issue: [FAILED_TWICE, TASK_PAUSED],
    plan: START_PLAN,
  };
  const [tools, decisions] = await Promise.all([
    taskRequests(userId, task.id),
    taskDecisions(userId, task.id, task.plan, kinds),
  ]);
  const names = new Map<string, Promise<string | undefined>>();
  const rows: Request[] = await Promise.all(
    tools.map(async ({ id, runId, service, tool, status, createdAt }) => {
      const name = names.get(tool) ?? titleShown(service, tool);
      names.set(tool, name);
      return {
        id,
        runId,
        createdAt,
        title: (await name) ?? tool,
        open: status === "waiting" || status === "running",
        status: status === "waiting" ? "" : (status ?? "unknown"),
      };
    }),
  );
  for (const request of decisions) {
    if (request.isUnreadable) continue;
    const { id, kind, createdAt, about, saved, context } = request;
    const status = statusOf(request);
    let title = titles[kind] ?? "Task decision";
    if (kind === START_PLAN) {
      const plan = snapshot.safeParse(context);
      if (
        plan.success
          ? !plan.data.details.tasks.some(
              (entry) => entry.task === task.identifier,
            )
          : status !== "waiting" || !needsPlanApproval
      )
        continue;
      if (plan.success) {
        const count = plan.data.details.tasks.length;
        title = `Project plan · ${count} ${count === 1 ? "task" : "tasks"}`;
      }
    }
    const open =
      status === "waiting" || status === "answered" || status === "stuck";
    const outcome =
      status === "done" && saved?.answer === "yes"
        ? "approved"
        : status === "done" && saved?.answer === "no" && kind === START_PLAN
          ? "declined"
          : status === "done" && kind === RUN_ASKS
            ? "answered"
            : status === "waiting"
              ? ""
              : status;
    // Superseded questions may no longer have a snapshot. Never show the
    // run's current question for an earlier request.
    const summary =
      kind === RUN_ASKS
        ? (question.safeParse(context).data?.details.tries[0]?.words ??
          (status === "waiting" &&
          current?.id === about &&
          current.lastWords === RUN_ASKS
            ? current.question
            : undefined))
        : undefined;
    rows.push({
      id,
      createdAt,
      title,
      summary: summary?.trim().split("\n")[0],
      runId: kinds.run.includes(kind) ? about : null,
      open,
      paused: kind === TASK_PAUSED && status === "waiting",
      status: outcome,
    });
  }
  return rows.sort(
    (a, b) =>
      b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id),
  );
}
