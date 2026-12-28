import { Button, EmptyState, StatusIndicator } from "@agent-tools/design-kit";
import type { ReactNode } from "react";
import type { Entry } from "../../../connectors/entries";
import {
  hasPartialAvailability,
  inspect,
  missingGrants,
} from "../../../connectors/inspection";
import { prefixOf, readUsage } from "../../../connectors/usage";
import { listCalls } from "../../../db/activity";
import { Page } from "../../../design/page";
import { readHomeBox } from "../../../home-box/state";
import { GROUPS } from "../../../services/groups";
import { headlineOf } from "./answer";
import styles from "./connected.module.css";
import { FilterOverview, type Item } from "./filter-overview";
import { HealthStrip, type Listed } from "./health-strip";
import { HomeIncident, RepairIncident } from "./incidents";
import { RecentActivity } from "./recent-activity";
import { ConnectorRow, WorkingColumns } from "./working-row";

export const Checking = () => <StatusIndicator busy>Checking…</StatusIndicator>;

export async function Connected({
  entries,
  userId,
  notice,
}: {
  entries: Entry[];
  userId: string;
  notice: ReactNode;
}) {
  const [usageOf, recent] = await Promise.all([
    readUsage(userId),
    listCalls(userId, {
      connectors: entries.map(({ connector }) => prefixOf(connector)),
      callsOnly: true,
    }),
  ]);
  const answers = await Promise.all(
    entries.map(
      async ({ connector, hasSaved }): Promise<Listed | undefined> => {
        const [inspection, usage] = await Promise.all([
          inspect(connector, userId),
          usageOf(connector),
        ]);
        const { result, permissions } = inspection;
        const waiting = !result.ok && result.error.code === "home_box_offline";
        if (!hasSaved && !result.ok && !waiting) return undefined;
        const missing = missingGrants(inspection);
        const state = waiting
          ? "waiting"
          : missing.length > 0
            ? "reauthorize"
            : result.ok && !hasPartialAvailability(inspection)
              ? "working"
              : "problem";
        return {
          connector,
          usage,
          result,
          permissions,
          notifications: inspection.notifications,
          state,
          missing,
          account: result.ok ? headlineOf(result.output) : undefined,
        };
      },
    ),
  );
  const listed = answers.filter((row) => row !== undefined);
  if (listed.length === 0) {
    return (
      <Page isWide>
        {notice}
        <EmptyState
          icon="grid"
          title="Nothing connected yet"
          actions={
            <Button
              href="/connectors/add"
              variant="primary"
              icon="plus"
              className="main-action"
            >
              Add a connector
            </Button>
          }
        >
          Connect a service, and your agents can use it.
        </EmptyState>
      </Page>
    );
  }
  const repairs = listed.filter(({ state }) => state === "reauthorize");
  const waiting = listed.filter(({ state }) => state === "waiting");
  const problems = listed.filter(({ state }) => state === "problem");
  const working = listed.filter(({ state }) => state === "working");
  const home = waiting.length > 0 ? await readHomeBox(userId) : undefined;
  const checkedAt = new Date();
  const attention: Item[] = repairs.map((row) => ({
    id: row.connector.service,
    services: [searchable(row, "needs reauthorization")],
    content: (
      <RepairIncident
        row={row}
        lastBlocked={
          recent.find(
            ({ tool, errorCode }) =>
              (errorCode === "missing_key" || errorCode === "unauthorized") &&
              row.missing.some(({ tools }) => tools.includes(tool)),
          )?.createdAt
        }
      />
    ),
  }));
  if (waiting.length > 0) {
    attention.push({
      id: "home-connection",
      services: waiting.map((row) =>
        searchable(row, "Home Connection offline waiting"),
      ),
      content: <HomeIncident rows={waiting} home={home} />,
    });
  }
  for (const row of problems) {
    attention.push({
      id: row.connector.service,
      services: [searchable(row, "needs attention")],
      content: <RepairIncident row={row} />,
    });
  }
  return (
    <div className={styles.page} data-search-layout data-flat-workspace>
      {notice}
      <FilterOverview
        attention={attention}
        working={working.map((row) => ({
          id: row.connector.service,
          services: [searchable(row, "working")],
          content: <ConnectorRow row={row} />,
        }))}
        columns={<WorkingColumns />}
        health={
          <HealthStrip
            groups={{
              working,
              reauthorize: repairs,
              waiting,
              problem: problems,
            }}
            home={home}
            checkedAt={checkedAt}
          />
        }
      >
        <RecentActivity rows={listed} calls={recent} />
      </FilterOverview>
    </div>
  );
}

// One incident can represent several offline services. All filters must
// match the same service, including when searching by agent and name.
function searchable(
  { connector, account, usage, state, missing }: Listed,
  status: string,
) {
  const { group, label, runsOn } = connector;
  const agent = usage.agents.map(({ name }) => name);
  return {
    words: [
      label,
      account,
      GROUPS[group],
      runsOn === "home-box" ? "local" : "hosted",
      status,
      ...agent,
      ...missing.map(({ label }) => label),
    ].join(" "),
    fields: {
      status: state === "working" ? [state] : [state, "attention"],
      category: group,
      location: runsOn,
      name: label,
      agent,
    },
  };
}
