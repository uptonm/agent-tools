type RequestId = { id: string };

/** A request can advance between reads. Keep the most recent observed stage. */
export function approvalBuckets<
  Waiting extends RequestId,
  InProgress extends RequestId,
  Decided extends RequestId,
>(waiting: Waiting[], inProgress: InProgress[], decided: Decided[]) {
  const decidedIds = new Set(decided.map(({ id }) => id));
  const inProgressIds = new Set(inProgress.map(({ id }) => id));
  return {
    waiting: waiting.filter(
      ({ id }) => !decidedIds.has(id) && !inProgressIds.has(id),
    ),
    inProgress: inProgress.filter(({ id }) => !decidedIds.has(id)),
    decided,
  };
}
