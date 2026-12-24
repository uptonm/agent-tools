import { EmptyState, GroupedList } from "@agent-tools/design-kit";
import { headers } from "next/headers";
import { requireOwner } from "../../../auth/clerk";
import { listCalls } from "../../../db/activity";
import type { Via } from "../../../db/schema";
import { Page } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { dayOf } from "../../../time";
import { type Call, CallRow } from "./call-row";
import { Filter } from "./filter";
import styles from "./page.module.css";

const DAY_MS = 24 * 60 * 60 * 1000;

const NOTHING: Record<Via | "any", string> = {
  any: "No calls yet",
  mcp: "No calls over MCP",
  cli: "No calls over the CLI",
};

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
    return names.get(day) ?? day;
  });
}

/** The names that more than one agent goes by. */
function findTwins(calls: Call[]): Set<string | null> {
  const addresses = Map.groupBy(calls, ({ agent }) => agent);
  return new Set(
    [...addresses]
      .filter(
        ([, group]) =>
          new Set(group.map(({ agentReturnsTo }) => agentReturnsTo)).size > 1,
      )
      .map(([name]) => name),
  );
}

export default async function Activity({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const userId = await requireOwner();
  const { via: wanted } = await searchParams;
  const via = wanted === "mcp" || wanted === "cli" ? wanted : undefined;
  const calls = await listCalls(userId, { via });
  // The host adds it. Without one, a day is one in UTC.
  const timeZone = (await headers()).get("x-vercel-ip-timezone") ?? "UTC";
  const twins = findTwins(calls);
  const filter = (via || calls.length > 0) && <Filter chosen={via} />;
  return (
    <>
      <PageHeader title="Activity">
        {filter && <div className={styles.inHeader}>{filter}</div>}
      </PageHeader>
      <Page>
        {filter && <div className={styles.below}>{filter}</div>}
        {calls.length === 0 ? (
          <EmptyState icon="activity" title={NOTHING[via ?? "any"]}>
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
                      hasTwin={twins.has(call.agent)}
                    />
                  )),
                }))}
              />
            </div>
            <p className={`ls-help ${styles.note}`}>
              The last 100 calls. Calls are kept for 30 days.
            </p>
          </>
        )}
      </Page>
    </>
  );
}
