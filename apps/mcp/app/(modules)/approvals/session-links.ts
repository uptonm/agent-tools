import { z } from "zod";
import type { SavedRequest } from "../../../db/approvals";
import { sessionLinks } from "../../../db/task-sessions";
import type { PresentedDecision } from "../../../decisions/look";
import {
  FAILED_TWICE,
  MERGE_YOURSELF,
  PLAN_PAUSED,
  READ_TWICE,
  RUN_ASKS,
  TASK_PAUSED,
  WORKER_UPDATE,
} from "../../../queue/runs";

const runKinds = new Set([
  RUN_ASKS,
  READ_TWICE,
  MERGE_YOURSELF,
  PLAN_PAUSED,
  WORKER_UPDATE,
]);
const issueKinds = new Set([FAILED_TWICE, TASK_PAUSED]);

export async function approvalSessionLinks(
  userId: string,
  requests: SavedRequest[],
  decisions: PresentedDecision[],
) {
  const runs = new Map(
    requests.flatMap(({ id, workerRunId }) =>
      workerRunId ? [[id, workerRunId] as const] : [],
    ),
  );
  const issues = new Map<string, string>();
  for (const { id, kind, about } of decisions) {
    if (runKinds.has(kind) && z.uuid().safeParse(about).success)
      runs.set(id, about);
    if (issueKinds.has(kind)) issues.set(id, about);
  }
  const { byRun, current } = await sessionLinks(
    userId,
    [...runs.values()],
    [...issues.values()],
  );
  const links = new Map<string, string | null>();
  for (const [id, run] of runs) {
    if (byRun.has(run)) links.set(id, byRun.get(run) ?? null);
  }
  for (const [id, issue] of issues) links.set(id, current.get(issue) ?? null);
  return links;
}
