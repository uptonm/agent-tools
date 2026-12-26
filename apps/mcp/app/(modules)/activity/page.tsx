import { EmptyState, GroupedList } from "@agent-tools/design-kit";
import { headers } from "next/headers";
import { requireOwner } from "../../../auth/clerk";
import { listCalls } from "../../../db/activity";
import { delegatedActivity } from "../../../db/approval-answers";
import { Page } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { dayOf, shortDayOf } from "../../../server/time";
import { toolboxes } from "../../../toolboxes";
import { type Call, CallRow } from "./call-row";
import { type Chosen, Filter } from "./filter";
import styles from "./page.module.css";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whatever isn't in here may have changed something. */
const READS = toolboxes
  .flatMap(({ tools }) => tools)
  .filter(({ effect }) => effect === "read")
  .map(({ name }) => name);

const WAYS = { mcp: "over MCP", cli: "over the CLI" };
const titleOfNothing = ({ via, show }: Chosen) =>
  `No ${show ?? "calls"} ${via ? WAYS[via] : "yet"}`;

/** Anyone can put anything in an address. */
const readChosen = ({ via, show }: Record<string, unknown>): Chosen => ({
  via: via === "mcp" || via === "cli" ? via : undefined,
  show: show === "changes" ? show : undefined,
});

export const metadata = { title: "Activity" };

/** The calls of each day, as the days are where the owner is. */
function byDay(calls: Call[], timeZone: string): Map<string, Call[]> {
  const now = Date.now();
  const names = new Map([
    [dayOf(new Date(now - DAY_MS), timeZone), "Yesterday"],
    [dayOf(new Date(now), timeZone), "Today"],
  ]);
  return Map.groupBy(calls, ({ createdAt }) => {
    const day = dayOf(createdAt, timeZone);
    return names.get(day) ?? shortDayOf(createdAt, timeZone);
  });
}

export default async function Activity({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const { via, show } = readChosen(await searchParams);
  const calls = await listCalls(userId, { via, notOf: show && READS });
  const delegated = await delegatedActivity(
    userId,
    calls.flatMap((call) => [
      call.id,
      ...(call.delegatedActivityId ? [call.delegatedActivityId] : []),
    ]),
  );
  // The host adds it. Without one, a day is one in UTC.
  const timeZone = (await headers()).get("x-vercel-ip-timezone") ?? "UTC";
  const filter = (via || show || calls.length > 0) && (
    <Filter chosen={{ via, show }} />
  );
  return (
    <>
      <PageHeader title="Activity">
        {filter && <div className={styles.inHeader}>{filter}</div>}
      </PageHeader>
      <Page>
        {filter && <div className={styles.below}>{filter}</div>}
        {calls.length === 0 ? (
          <EmptyState icon="activity" title={titleOfNothing({ via, show })}>
            What agents and machines do with your tools is listed here.
          </EmptyState>
        ) : (
          <>
            <div className={styles.list}>
              <GroupedList
                groups={[...byDay(calls, timeZone)].map(([title, group]) => ({
                  title,
                  count: group.length,
                  children: group.map((call) => (
                    <CallRow
                      key={call.id}
                      call={call}
                      answered={delegated.get(call.id)}
                      delegated={
                        call.delegatedActivityId
                          ? delegated.get(call.delegatedActivityId)
                          : undefined
                      }
                    />
                  )),
                }))}
              />
            </div>
            <p className={`ls-help ${styles.note}`}>
              The last 100 {show ?? "calls"}. Calls are kept for 30 days.
            </p>
          </>
        )}
      </Page>
    </>
  );
}
