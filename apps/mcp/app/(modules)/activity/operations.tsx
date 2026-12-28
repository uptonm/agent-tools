import { EmptyState, TextLink } from "@agent-tools/design-kit";
import {
  breakdown,
  type Entry,
  matchesView,
  totalsOf,
  viewCounts,
} from "../../../activity/ledger";
import { readChosen, views } from "../../../activity/selection";
import { ACTIVITY_WINDOW, activityWindow } from "../../../activity/window";
import { requireOwner } from "../../../auth/clerk";
import { listEnded } from "../../../db/approvals";
import { drainActivity, progressOf } from "../../../db/drains";
import { listOver } from "../../../decisions/look";
import { SidePanel } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { TitledCard } from "../../../design/titled-card";
import { retiredCall, retiredDecision } from "../../../inbox/terminal";
import { shortDayOf } from "../../../server/time";
import { spelledOut } from "../../../texts/hidden";
import { Name } from "../../untrusted";
import { SearchShortcut } from "../guided-search";
import { DrainReport } from "../machines/drain-report";
import { Filter } from "./filter";
import { approvalWords, Ledger, Rail, Summary } from "./ledger-view";
import { activityTimeZone } from "./load";
import styles from "./page.module.css";
import { activityUpdates, RecordedUpdates } from "./recorded-updates";

const SOURCE = { cli: "over the CLI", mcp: "over MCP" };

function options(
  entries: Entry[],
  key: "actor" | "connector",
  chosen?: string,
) {
  const isActor = key === "actor";
  const all = isActor ? "Agent" : "Connector";
  const known = breakdown(entries, key).map(([value, group]) => ({
    value,
    label: `${spelledOut(((isActor ? group[0]?.actorName : group[0]?.connectorName) ?? all).slice(0, 80))} · ${group.length}`,
  }));
  if (chosen && !known.some(({ value }) => value === chosen))
    known.push({ value: chosen, label: `Selected ${all.toLowerCase()} · 0` });
  return [{ value: "", label: `${all} · ${entries.length}` }, ...known];
}

export async function Operations({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const chosen = readChosen(await searchParams);
  const {
    via,
    show,
    q,
    actor,
    connector,
    view,
    notActor,
    notConnector,
    notVia,
  } = chosen;
  const excluded = Boolean(notActor || notConnector || notVia);
  const wasFiltered = Boolean(
    excluded ||
      via ||
      show ||
      q ||
      actor ||
      connector ||
      (view && view !== "all"),
  );
  const [
    { now, searched, filtered, windowSize },
    drains,
    updates,
    timeZone,
    expired,
  ] = await Promise.all([
    activityWindow(userId, chosen),
    via || notVia ? [] : drainActivity(userId),
    wasFiltered ? [] : activityUpdates(userId),
    activityTimeZone(),
    wasFiltered
      ? []
      : Promise.all([listEnded(userId), listOver(userId)]).then(
          ([calls, decisions]) =>
            [...calls, ...decisions].flatMap((row) => {
              const terminal =
                "tool" in row ? retiredCall(row) : retiredDecision(row);
              return terminal?.state === "expired"
                ? [{ id: row.id, ...terminal }]
                : [];
            }),
        ),
  ]);
  const matching = filtered.filter((entry) => matchesView(entry, view));
  const totals = totalsOf(matching);
  const counts = viewCounts(filtered);
  const dateRange = [
    ...new Set(
      [matching.at(-1), matching[0]].flatMap((entry) =>
        entry ? [shortDayOf(entry.call.createdAt, timeZone)] : [],
      ),
    ),
  ].join(" – ");
  const rail = () => (
    <Rail
      entries={matching}
      attention={totals.attention}
      chosen={chosen}
      now={now}
      timeZone={timeZone}
    />
  );
  return (
    <>
      <PageHeader title="Activity">
        <SearchShortcut noun="call" />
      </PageHeader>
      <div className={styles.activity} data-search-layout data-flat-workspace>
        <Filter
          chosen={chosen}
          tabs={views.map((tab) => ({ ...tab, count: counts[tab.id] }))}
          actors={options(
            searched.filter(
              (entry) =>
                entry.connector !== notConnector &&
                (!connector || entry.connector === connector) &&
                matchesView(entry, view),
            ),
            "actor",
            actor ?? notActor,
          )}
          connectors={options(
            searched.filter(
              (entry) =>
                entry.actor !== notActor &&
                (!actor || entry.actor === actor) &&
                matchesView(entry, view),
            ),
            "connector",
            connector ?? notConnector,
          )}
          breakdown={
            matching.length > 0 && (
              <>
                <p className={styles.note}>{approvalWords(totals)}</p>
                {rail()}
              </>
            )
          }
        />
        <Summary
          totals={totals}
          count={matching.length}
          dateRange={dateRange}
        />
        <section className={styles.ledgerZone} aria-label="Call ledger">
          {matching.length ? (
            <Ledger
              entries={matching}
              chosen={chosen}
              now={now}
              timeZone={timeZone}
            />
          ) : (
            <EmptyState
              icon="activity"
              title={
                excluded || actor || connector || q || (view && view !== "all")
                  ? "No matching calls"
                  : `No ${show ?? "calls"} ${via ? SOURCE[via] : "yet"}`
              }
            >
              {wasFiltered
                ? "Try a different search or filter."
                : "What agents and machines do with your tools is listed here."}
            </EmptyState>
          )}
          {windowSize > 0 && (
            <p className={styles.note}>
              The last {ACTIVITY_WINDOW} {show ?? "calls"}. Calls are kept for
              30 days.
            </p>
          )}
        </section>
        {matching.length > 0 && (
          <div className={styles.desktopRail}>
            <SidePanel title="Breakdown">{rail()}</SidePanel>
          </div>
        )}
        {expired.length > 0 && (
          <TitledCard title={`Expired approvals (${expired.length})`}>
            <ul>
              {expired.map(({ id, actor, reason }) => (
                <li key={id}>
                  <TextLink href={`/approvals/${id}`}>Expired request</TextLink>{" "}
                  · {actor.name} · {reason}
                </li>
              ))}
            </ul>
          </TitledCard>
        )}
        <RecordedUpdates updates={updates} now={now} timeZone={timeZone} />
        {drains.length > 0 && (
          <TitledCard title="Machine drains">
            {drains.map((drain) => {
              const progress = progressOf(drain);
              return (
                <details key={drain.id}>
                  <summary>
                    <Name text={drain.name} /> ·{" "}
                    {progress.zero
                      ? "0 running"
                      : progress.timedOut
                        ? "Timed out"
                        : drain.releasedAt
                          ? "Ended early"
                          : "Draining"}{" "}
                    · {shortDayOf(drain.startedAt, timeZone)}{" "}
                    {drain.startedAt.toLocaleTimeString("en-US", {
                      timeZone,
                      hour: "numeric",
                      minute: "2-digit",
                    })}
                  </summary>
                  <DrainReport drain={drain} />
                </details>
              );
            })}
          </TitledCard>
        )}
      </div>
    </>
  );
}
