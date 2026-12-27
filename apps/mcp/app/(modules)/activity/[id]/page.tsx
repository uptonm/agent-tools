import { BackLink, PageHeader } from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { listCalls } from "../../../../db/activity";
import { dayOf } from "../../../../server/time";
import { Actor } from "../call-row";
import { Detail } from "../detail";
import { actorOf, BURST_WINDOW, groupDay, ledgerOf } from "../ledger";
import { Ledger } from "../ledger-view";
import { activityTimeZone, answersFor } from "../load";
import styles from "../page.module.css";
import { activityUpdate, RecordedUpdate } from "../recorded-updates";
import { activityHref, readChosen } from "../selection";

export const metadata = { title: "Activity record" };

export default async function ActivityRecord({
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
        <PageHeader breadcrumb={<BackLink href={back}>Activity</BackLink>} />
        <div className={styles.activity}>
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
        <PageHeader breadcrumb={<BackLink href={back}>Activity</BackLink>} />
        <div className={styles.activity}>
          <div>
            <h1 className="ls-h1">
              {members.length} reads · {first.operation.what}
            </h1>
            <Actor entry={first} />
          </div>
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
      <PageHeader breadcrumb={<BackLink href={back}>Activity</BackLink>} />
      <div className={styles.activity}>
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
