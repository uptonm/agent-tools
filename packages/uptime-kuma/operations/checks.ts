import { ToolError } from "@agent-tools/internal";
import { summarizeLatency } from "./beats";
import { type Board, freshnessOf } from "./board";
import { findMonitor } from "./monitors";

const needsSignIn = () =>
  new ToolError(
    "invalid_input",
    "The public status page doesn't have this. It takes a sign-in: add a username and password on the Connectors page.",
  );

/** One monitor's recent checks, with the reason each failed one gave. */
export function listChecks(
  board: Board,
  ref: string,
  { since, limit }: { since?: string; limit: number },
) {
  if (board.isCached) throw needsSignIn();
  const { id, name, type, url } = findMonitor(board, ref);
  const all = board.beats.get(id) ?? [];
  const start = since && new Date(since).toISOString();
  const beats = all
    .filter(({ at }) => !start || (at !== null && at >= start))
    .slice(-limit);
  return {
    monitor: { id, name, type, url },
    beats,
    returned: beats.length,
    available: all.length,
    latency: summarizeLatency(beats),
    freshness: freshnessOf(board),
  };
}

/** Stored certificates, soonest to expire first. Invalid ones always show. */
export function listCertificates(board: Board, withinDays?: number) {
  if (!board.certificates) throw needsSignIn();
  const names = new Map(
    board.groups.flatMap(({ monitors }) =>
      monitors.map(({ id, name }) => [id, name]),
    ),
  );
  const daysLeft = (days: number | null) => days ?? Number.POSITIVE_INFINITY;
  const certificates = board.certificates
    .filter(
      ({ valid, daysRemaining }) =>
        valid === false ||
        withinDays === undefined ||
        daysLeft(daysRemaining) <= withinDays,
    )
    .toSorted((a, b) => daysLeft(a.daysRemaining) - daysLeft(b.daysRemaining))
    .map((each) => ({
      ...each,
      monitorName: names.get(each.monitorId) ?? null,
    }));
  return { certificates, freshness: freshnessOf(board) };
}
