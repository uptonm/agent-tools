import { approvals, reconcileOrder, type Settings } from "../db/queue";
import { ownerPlanIssues } from "./linear";

/** Linear supplies membership and the initial order only. Include blocked and
 * unapproved issues. Filtering either before reconciliation loses their slots. */
export async function dispatchLine(userId: string, settings: Settings) {
  const ids = settings.projects.map(({ id }) => id);
  const issues = ids.length ? await ownerPlanIssues(userId, ids) : [];
  const yeses = await approvals(
    userId,
    issues.map(({ id }) => id),
  );
  if (!settings.dispatchOrder) {
    issues.sort(
      (a, b) =>
        (yeses.get(b.id)?.nowAt?.getTime() ?? 0) -
        (yeses.get(a.id)?.nowAt?.getTime() ?? 0),
    );
  }
  const order = await reconcileOrder(
    userId,
    settings,
    issues.map((issue) => issue.id),
  );
  if (!order) return;
  const byId = new Map(issues.map((issue) => [issue.id, issue]));
  return {
    order,
    yeses,
    allIssues: issues,
    issues: order.flatMap((id) => byId.get(id) ?? []),
  };
}
