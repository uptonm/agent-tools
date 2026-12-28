import { notFound } from "next/navigation";
import { z } from "zod";
import {
  actorOf,
  BURST_WINDOW,
  groupDay,
  ledgerOf,
} from "../../../../activity/ledger";
import { activityHref, readChosen } from "../../../../activity/selection";
import { answersFor } from "../../../../activity/window";
import { requireOwner } from "../../../../auth/clerk";
import { listCalls } from "../../../../db/activity";
import { PageHeader } from "../../../../design/page-header";
import { dayOf } from "../../../../server/time";
import { livePage } from "../../live-page";
import { Burst, Detail } from "../detail";
import { Ledger } from "../ledger-view";
import { activityTimeZone } from "../load";
import styles from "../page.module.css";
import { activityUpdate, RecordedUpdate } from "../recorded-updates";

export const metadata = { title: "Activity record" };

async function ActivityRecord({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const id = z.uuid().safeParse((await params).id).data;
  if (!id) notFound();
  const [call] = await listCalls(userId, { id });

  const query = await searchParams;
  const chosen = readChosen(query);
  const burst = z.uuid().safeParse(query.burst).data;
  if (query.burst !== undefined && !burst) notFound();
  const now = Date.now();
  const timeZone = await activityTimeZone();
  const back = activityHref(chosen);

  if (!call) {
    const update = !burst && (await activityUpdate(userId, id));
    if (!update) notFound();
    return (
      <>
        <PageHeader
          title="Recorded update"
          parents={[{ href: back, label: "Activity" }]}
        />
        <div className={styles.activity} data-flat-workspace>
          <RecordedUpdate update={update} now={now} timeZone={timeZone} />
        </div>
      </>
    );
  }

  const who = {
    agentId: call.agentId ?? undefined,
    machineId: call.machineId ?? undefined,
  };
  if (burst) {
    const [last] = await listCalls(userId, { id: burst, ...who });
    if (
      !last ||
      last.id === call.id ||
      +last.createdAt > +call.createdAt ||
      +call.createdAt - +last.createdAt > BURST_WINDOW ||
      dayOf(last.createdAt, timeZone) !== dayOf(call.createdAt, timeZone)
    )
      notFound();
    const calls = await listCalls(userId, {
      ...who,
      tool: call.tool,
      from: last.createdAt,
      // Postgres stores finer timestamps than JavaScript dates. The IDs below
      // trim the query back to the selected rows within each millisecond.
      through: new Date(+call.createdAt + 1),
    });
    const entries = await ledgerOf(calls, new Map(), now);
    // The UUID tie-break keeps the same boundaries when two calls share a timestamp.
    const firstIndex = entries.findIndex((entry) => entry.call.id === call.id);
    const lastIndex = entries.findIndex((entry) => entry.call.id === last.id);
    const members =
      firstIndex >= 0 && lastIndex > firstIndex
        ? groupDay(entries.slice(firstIndex, lastIndex + 1))[0]
        : undefined;
    const first = members?.[0];
    if (!first || !members || members.at(-1)?.call.id !== last.id) notFound();
    return (
      <>
        <PageHeader
          title="Grouped reads"
          parents={[{ href: back, label: "Activity" }]}
        />
        <div className={styles.activity} data-flat-workspace>
          <Burst members={members} />
          <Ledger
            entries={members}
            chosen={chosen}
            timeZone={timeZone}
            now={now}
            ungrouped
          />
        </div>
      </>
    );
  }

  const others = await listCalls(userId, who);
  const recent = others
    .filter((row) => row.id !== id && actorOf(row) === actorOf(call))
    .slice(0, 5);
  const calls = [call, ...recent];
  const [entry, ...entries] = await ledgerOf(
    calls,
    await answersFor(userId, calls),
    now,
  );
  if (!entry) notFound();
  return (
    <>
      <PageHeader
        title="Call details"
        parents={[{ href: back, label: "Activity" }]}
      />
      <div className={styles.activity} data-flat-workspace>
        <Detail
          entry={entry}
          recent={entries}
          chosen={chosen}
          now={now}
          timeZone={timeZone}
        />
      </div>
    </>
  );
}

export default livePage("activity", ActivityRecord);
