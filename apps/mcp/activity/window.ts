import { listCalls } from "../db/activity";
import { delegatedActivity } from "../db/approval-answers";
import { toolboxes } from "../toolboxes";
import { type Call, type Entry, ledgerOf, searchEntries } from "./ledger";
import type { Chosen } from "./selection";

export const ACTIVITY_WINDOW = 100;

export const answersFor = (userId: string, calls: Call[]) =>
  delegatedActivity(
    userId,
    calls.flatMap(({ id, delegatedActivityId }) =>
      delegatedActivityId ? [id, delegatedActivityId] : [id],
    ),
  );

export function matchesSelection(entry: Entry, chosen: Chosen) {
  return (
    (!chosen.actor || chosen.actor === entry.actor) &&
    (!chosen.connector || chosen.connector === entry.connector) &&
    entry.actor !== chosen.notActor &&
    entry.connector !== chosen.notConnector
  );
}

/** The same recent call window for the page and its counts in activity_list. */
export async function activityWindow(userId: string, chosen: Chosen) {
  const reads =
    chosen.show === "changes"
      ? toolboxes.flatMap(({ tools }) =>
          tools
            .filter(({ effect }) => effect === "read")
            .map(({ name }) => name),
        )
      : undefined;
  const calls = await listCalls(userId, {
    limit: ACTIVITY_WINDOW,
    via: chosen.via,
    notOf: reads,
  });
  const now = Date.now();
  const entries = await ledgerOf(calls, await answersFor(userId, calls), now);
  const searchable = reads
    ? entries.filter(({ read, outcome }) => !read && outcome !== "preview")
    : entries;
  const searched = searchEntries(searchable, chosen.q).filter(
    (entry) => !chosen.notVia || entry.call.via !== chosen.notVia,
  );
  return {
    now,
    searched,
    filtered: searched.filter((entry) => matchesSelection(entry, chosen)),
    windowSize: calls.length,
  };
}
