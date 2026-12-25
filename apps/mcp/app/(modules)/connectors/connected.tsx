import {
  Button,
  DataTable,
  EmptyState,
  Icon,
  ListRow,
  StatusIndicator,
} from "@agent-tools/design-kit";
import type { Connector, ToolResult } from "@agent-tools/internal";
import { type ReactNode, Suspense } from "react";
import { Page, Stack } from "../../../design/page";
import { ago } from "../../../server/time";
import { ServiceTile } from "../../../services/service-tile";
import { headlineOf } from "./answer";
import { check, problemOf } from "./check";
import { CheckState } from "./check-state";
import styles from "./connected.module.css";
import { pathOf } from "./draft";
import type { Entry } from "./entries";
import { HomeLegend, HomeMark, HomeProblem } from "./home";
import type { Usage } from "./usage";

interface Props {
  /** Only the connected ones. */
  entries: Entry[];
  userId: string;
  usageOf: (connector: Connector) => Usage;
}

const isWaiting = (result: ToolResult) =>
  !result.ok && result.error.code === "home_box_offline";

/**
 * What's connected. The rows are there right away, and each says how it's doing
 * as soon as its service has answered. Once all have, what needs fixing is first.
 */
export function Connected({ notice, ...props }: Props & { notice: ReactNode }) {
  const saved = props.entries.filter(({ hasSaved }) => hasSaved);
  return (
    <Suspense
      fallback={
        <Page isWide>
          <Stack>
            {notice}
            {saved.length > 0 ? (
              <List {...props} entries={saved} />
            ) : (
              <Checking />
            )}
          </Stack>
        </Page>
      }
    >
      <Answered notice={notice} {...props} />
    </Suspense>
  );
}

async function Answered({ notice, ...props }: Props & { notice: ReactNode }) {
  const { entries, userId } = props;
  const answers = await Promise.all(
    entries.map(async (entry) => ({
      entry,
      result: await check(entry.connector, userId),
    })),
  );
  const there = answers.filter(
    ({ entry, result }) => entry.hasSaved || result.ok || isWaiting(result),
  );
  if (there.length === 0) {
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
  const rank = ({ result }: (typeof there)[number]) =>
    result.ok || isWaiting(result) ? 1 : 0;
  return (
    <Page isWide>
      <Stack>
        {notice}
        {there.some(({ result }) => isWaiting(result)) && (
          <HomeProblem userId={userId} />
        )}
        <List
          {...props}
          entries={there
            .toSorted((one, other) => rank(one) - rank(other))
            .map(({ entry }) => entry)}
        />
      </Stack>
    </Page>
  );
}

const COLUMNS = [
  { key: "name", label: "Name" },
  { key: "account", label: "Account" },
  { key: "usedBy", label: "Used by", width: 110 },
  { key: "lastUsed", label: "Last used", width: 120 },
  { key: "state", label: "State", width: 180 },
];

/** A table where there's room for one, and rows on a phone. The one that doesn't fit is hidden. */
function List({ entries, userId, usageOf }: Props) {
  const isLocal = ({ connector }: Entry) => connector.runsOn === "home-box";
  const lines = entries.map((entry) => {
    const { service, label, onlyFor } = entry.connector;
    const { agents, lastUsedAt } = usageOf(entry.connector);
    const users =
      agents === 0
        ? "No agents"
        : `${agents} ${agents === 1 ? "agent" : "agents"}`;
    const one = { connector: entry.connector, userId };
    return {
      service,
      label,
      one,
      mark: isLocal(entry) && <HomeMark />,
      usedBy: onlyFor ? `Only ${onlyFor}` : users,
      // Activity only has calls of tools, so it can't say for one without any.
      lastUsed: onlyFor ? "" : lastUsedAt ? ago(lastUsedAt) : "Not lately",
    };
  });
  return (
    <div className={styles.room}>
      <div className={styles.table}>
        <DataTable
          caption="Connectors"
          columns={COLUMNS}
          rowKey="service"
          rows={lines.map(({ service, label, one, mark, ...line }) => ({
            ...line,
            service,
            name: (
              <span className={styles.name}>
                <ServiceTile service={service} size={28} />
                <a href={pathOf(service)}>{label}</a>
                {mark}
              </span>
            ),
            account: (
              <Suspense>
                <Account {...one} />
              </Suspense>
            ),
            state: (
              <span className={styles.state}>
                <Suspense fallback={<Checking />}>
                  <State {...one} />
                </Suspense>
                <Icon name="chevron-right" size={14} color="text-muted" />
              </span>
            ),
          }))}
        />
      </div>
      <ul className={styles.rows}>
        {lines.map(({ service, label, one, mark, lastUsed }) => (
          <li key={service}>
            <ListRow
              href={pathOf(service)}
              lead={<ServiceTile service={service} size={36} />}
              title={
                <>
                  {label}
                  {mark}
                </>
              }
              subtitle={
                <Suspense fallback="Checking…">
                  <Summary {...one} />
                </Suspense>
              }
              trail={
                <>
                  <Suspense
                    fallback={<span className="ls-time">{lastUsed}</span>}
                  >
                    <Trail {...one} lastUsed={lastUsed} />
                  </Suspense>
                  <Icon name="chevron-right" size={14} color="text-muted" />
                </>
              }
            />
          </li>
        ))}
      </ul>
      {entries.some(isLocal) && <HomeLegend userId={userId} verb="Through" />}
    </div>
  );
}

const Checking = () => <StatusIndicator busy>Checking…</StatusIndicator>;

interface One {
  connector: Connector;
  userId: string;
}

async function Account({ connector, userId }: One) {
  const result = await check(connector, userId);
  return (result.ok && headlineOf(result.output)) || "—";
}

async function State({ connector, userId }: One) {
  const result = await check(connector, userId);
  return <CheckState connector={connector} result={result} />;
}

/** On a phone, a row says whose account it is, or what's wrong. */
async function Summary({ connector, userId }: One) {
  const result = await check(connector, userId);
  if (result.ok) return headlineOf(result.output) || "Working";
  const problem = problemOf(connector, result);
  if (isWaiting(result)) return problem;
  return <span className={styles.bad}>{problem}</span>;
}

/** And when it was last used, unless something is wrong. */
async function Trail({
  connector,
  userId,
  lastUsed,
}: One & { lastUsed: string }) {
  const result = await check(connector, userId);
  return result.ok || isWaiting(result) ? (
    <span className="ls-time">{lastUsed}</span>
  ) : (
    <Icon name="alert" />
  );
}
