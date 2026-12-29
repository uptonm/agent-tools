import { ToolError } from "@agent-tools/internal";
import type { DetailIssue } from "@agent-tools/linear/tasks";
import {
  approvals,
  endedRuns,
  openBuilders,
  openTaskRun,
  readersOf,
  readSettings,
  startPlan,
  workerTasks,
} from "../db/queue";
import { workersOf } from "../workers";
import { linearLabelsOf, pickupLabels, reviewedLabels } from "./labels";
import { detailIssue } from "./linear";
import { lookSoon } from "./look";
import {
  couldStart,
  hasCurrentYes,
  isBlocked,
  isEpic,
  isIdea,
  isResearch,
  isSpike,
  needsApproval,
  researchVersion,
  stamp,
  versionOf,
} from "./text";

const kindOf = (issue: DetailIssue): "Epic" | "Idea" | "Spike" | "Task" =>
  issue.hasChildren || isEpic(issue)
    ? "Epic"
    : isSpike(issue)
      ? "Spike"
      : isIdea(issue)
        ? "Idea"
        : "Task";

/** Model names and providers for the runs shown on the owner's task page. */
export async function taskRunModels(userId: string, ids: readonly string[]) {
  if (ids.length === 0) return [];
  return workersOf(userId)
    .models(ids)
    .catch(() => []);
}

export async function taskDetailOf(userId: string, id: string) {
  const settings = await readSettings(userId);
  const detail = await detailIssue(userId, id);
  if (!detail) return undefined;
  const { task, descendants } = detail;
  const ids = [task.id, ...descendants.map(({ id }) => id)];
  const [yeses, busy, open, history] = await Promise.all([
    approvals(userId, ids),
    openBuilders(userId, ids),
    openTaskRun(userId, task.id),
    endedRuns(userId, task.id),
  ]);
  const author = open ?? history[0];
  const reader = author && (await readersOf(author)).at(-1);
  const plan = settings.projects.find(({ id }) => id === task.plan);
  const stored = yeses.get(task.id);
  const approved = hasCurrentYes(task, stored);
  const priority = approved && !!stored?.nowAt;
  const kind =
    isIdea(task) && (priority || isResearch(author?.version))
      ? ("Spike" as const)
      : kindOf(task);
  const routing =
    author?.routing ??
    pickupLabels(task, approved ? (stored?.labels ?? null) : null).routing;
  const canOffer =
    plan &&
    !task.isGone &&
    !open &&
    !["completed", "canceled", "duplicate"].includes(task.state);
  const candidates =
    kind === "Epic"
      ? descendants.filter(
          (issue) => kindOf(issue) === "Task" && issue.plan === plan?.id,
        )
      : [task];
  const entries = canOffer
    ? candidates.flatMap((issue) => {
        const research = kind === "Idea" || kind === "Spike";
        const version = research ? researchVersion(issue) : versionOf(issue);
        const earlier = yeses.get(issue.id);
        if (
          !couldStart(issue, version) ||
          busy.has(issue.id) ||
          (kind !== "Epic" && isBlocked(issue))
        )
          return [];
        const same =
          earlier?.version === version && hasCurrentYes(issue, earlier);
        if (same && earlier.nowAt) return [];
        return [
          {
            issue,
            version,
            labels: reviewedLabels(
              issue,
              earlier?.version === version ? earlier.labels : null,
            ),
            previous: same ? earlier : undefined,
          },
        ];
      })
    : [];
  const action =
    plan && entries.length > 0
      ? {
          label:
            kind === "Epic"
              ? `Build all ${entries.length}`
              : kind === "Idea"
                ? "Spike now"
                : kind === "Spike"
                  ? "Research now"
                  : "Build now",
          snapshot: stamp(
            "start-now",
            task.id,
            kind,
            plan.repo,
            entries.map(({ issue, version, labels, previous }) => [
              issue.id,
              issue.parent?.id,
              issue.priority,
              issue.labels,
              version,
              labels,
              previous?.approvedAt,
            ]),
          ),
          observedEdit: settings.taskEdit?.id,
          entries,
        }
      : undefined;
  return {
    task,
    descendants,
    kind,
    plan,
    approved,
    stored,
    observedEdit: settings.taskEdit?.id,
    needsPlanApproval: needsApproval(task, stored, busy),
    priority,
    action,
    author,
    reader,
    history,
    routing,
    open,
    linearLabels: linearLabelsOf(task),
  };
}

/** A proxy can prioritize a worker's task only after the owner approved its current text. */
export async function proxyTaskDetail(userId: string, id: string) {
  const detail = await taskDetailOf(userId, id);
  if (
    detail?.action &&
    !detail.approved &&
    (await workerTasks(userId, [detail.task.id])).has(detail.task.id)
  )
    return { ...detail, action: undefined };
  return detail;
}

/** Recheck the exact snapshot shown on the page or supplied by a proxy. */
export async function startNow(
  userId: string,
  id: string,
  snapshot: string,
  expected?: "Task" | "Idea" | "Spike",
) {
  const detail = await (expected ? proxyTaskDetail : taskDetailOf)(userId, id);
  const nowAction = detail?.action;
  const plan = detail?.plan;
  const changed = () =>
    new ToolError(
      "invalid_input",
      "This work changed since you opened it. Read the current text before starting it.",
    );
  if (
    (expected && detail?.kind !== expected) ||
    !plan ||
    !nowAction ||
    nowAction.snapshot !== snapshot
  )
    throw changed();
  const now = new Date();
  const texts = nowAction.entries.flatMap(
    ({ issue, version, labels, previous }) =>
      previous
        ? []
        : [
            {
              issueId: issue.id,
              version,
              labels,
              plan: plan.id,
              nowAt: now,
            },
          ],
  );
  const promote = nowAction.entries.flatMap(({ previous }) =>
    previous ? [previous] : [],
  );
  if (
    !(await startPlan(
      userId,
      { ...plan, adds: false },
      texts,
      now,
      promote,
      nowAction.observedEdit,
      nowAction.entries.map(({ issue }) => issue.id),
    ))
  ) {
    throw changed();
  }
  lookSoon(userId);
}
