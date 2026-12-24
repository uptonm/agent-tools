import {
  AppIconTile,
  Avatar,
  Card,
  DescriptionList,
  InlineAlert,
  ListRow,
  SectionHeader,
  StatusIndicator,
} from "@agent-tools/design-kit";
import type { Part } from "@agent-tools/internal";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { countWeek } from "../../../../db/activity";
import { listAgents } from "../../../../db/agents";
import { Choice } from "../../../../design/choice";
import { Fold } from "../../../../design/fold";
import { Page, PageWithRail, Stack } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { PLACES } from "../../../../services/places";
import { ServiceTile } from "../../../../services/service-tile";
import { ago, agoAfter, dayOf } from "../../../../time";
import { Untrusted } from "../../../untrusted";
import { type Entry, listEntries } from "../../connectors/entries";
import { Access, aboutLevel } from "../access";
import { allow, choose, disconnect, reset } from "../actions";
import { AlwaysAsks, Defaults } from "../defaults";
import {
  type Agent,
  alwaysAskIn,
  isWaiting,
  LEVELS,
  TOOL_LISTS,
} from "../levels";
import { NewAgent } from "../new-agent";
import { ReturnsTo } from "../returns-to";
import styles from "./page.module.css";

// Not its name, which an agent can choose so that it looks like another page.
export const metadata = { title: "Agent" };

const count = (many: number) => `${many} ${many === 1 ? "tool" : "tools"}`;

/** One agent: who it is, and what it may do. */
export default async function AgentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const userId = await requireOwner();
  const { data: id } = z.uuid().safeParse((await params).id);
  const agent = (await listAgents(userId)).find((each) => each.id === id);
  if (!agent) notFound();
  const [entries, week] = await Promise.all([
    listEntries(userId),
    countWeek(userId, agent.id),
  ]);
  const known = {
    offered: entries.map(({ connector }) => connector),
    connected: connectedIn(entries),
  };
  const defaults = <Defaults {...known} />;
  const header = (
    <PageHeader
      title="Agent"
      parents={[{ label: "Agents", href: "/agents", icon: "bot" }]}
    />
  );
  if (isWaiting(agent)) {
    return (
      <>
        {header}
        <Page>
          <NewAgent agent={agent} isAlone>
            {defaults}
          </NewAgent>
        </Page>
      </>
    );
  }
  const { returnsTo, allowedAt, lastSeenAt, disconnectedAt } = agent;
  return (
    <>
      {header}
      <PageWithRail
        top={
          <>
            <Title agent={agent} />
            {disconnectedAt ? (
              <Stack>
                <InlineAlert
                  tone="neutral"
                  title={`Disconnected on ${dayOf(disconnectedAt)}`}
                >
                  It stays out until you let it back in, even if you approve it
                  at sign-in again. It then starts over with the defaults.
                </InlineAlert>
                <TitledCard title="What it gets once you let it back in">
                  {defaults}
                  <form action={allow} className={styles.end}>
                    <input type="hidden" name="id" value={agent.id} />
                    <SubmitButton
                      size="lg"
                      variant="primary"
                      className="main-action"
                      working="Letting it in…"
                    >
                      Let it back in
                    </SubmitButton>
                  </form>
                </TitledCard>
              </Stack>
            ) : (
              <>
                <Levels agent={agent} entries={entries} />
                <Tools agent={agent} />
                <Fold title="Back to the defaults">
                  <p className={styles.before}>
                    It then has this, whatever you chose before:
                  </p>
                  <Defaults {...known} saysWhatAsks={false} />
                  <form action={reset} className={styles.end}>
                    <input type="hidden" name="id" value={agent.id} />
                    <SubmitButton size="lg" working="Going back…">
                      Back to the defaults
                    </SubmitButton>
                  </form>
                </Fold>
              </>
            )}
          </>
        }
        rail={
          <>
            <TitledCard title="Connection">
              <DescriptionList
                labelWidth={88}
                items={[
                  {
                    label: "Status",
                    value: disconnectedAt ? (
                      <StatusIndicator>Disconnected</StatusIndicator>
                    ) : (
                      <StatusIndicator tone="success">
                        Connected
                      </StatusIndicator>
                    ),
                  },
                  {
                    label: "Returns to",
                    value: <Untrusted text={returnsTo} />,
                  },
                  {
                    label: "Allowed",
                    value: allowedAt ? dayOf(allowedAt) : "Never",
                  },
                  {
                    label: "Last used",
                    value: lastSeenAt ? ago(lastSeenAt) : "Never",
                  },
                ]}
              />
            </TitledCard>
            <TitledCard title="This week">
              <DescriptionList
                labelWidth={88}
                items={[
                  { label: "Calls", value: week.calls.toLocaleString("en") },
                  {
                    label: "Asked you",
                    value: week.asked.toLocaleString("en"),
                  },
                  { label: "Denied", value: week.denied.toLocaleString("en") },
                ]}
              />
            </TitledCard>
          </>
        }
      />
    </>
  );
}

const connectedIn = (entries: Entry[]) =>
  entries
    .filter(({ isConnected }) => isConnected)
    .map(({ connector }) => connector);

/** The kit's header for a service, with a name and an address that aren't ours. */
function Title({
  agent: { id, name, returnsTo, lastSeenAt, disconnectedAt },
}: {
  agent: Agent;
}) {
  return (
    <header className={styles.title}>
      <Avatar name="Agent" bot size={48} />
      <h1 className="ls-h1">
        <Untrusted text={name} />
      </h1>
      <div className={styles.address}>
        <ReturnsTo address={returnsTo} />
      </div>
      {/* The facts beside it say it where there's room for them. */}
      <div className={styles.used}>
        {disconnectedAt ? (
          <StatusIndicator>Disconnected</StatusIndicator>
        ) : (
          <StatusIndicator tone={lastSeenAt ? "success" : "neutral"}>
            {lastSeenAt ? `Used ${agoAfter(lastSeenAt)}` : "Never used"}
          </StatusIndicator>
        )}
      </div>
      {!disconnectedAt && (
        <form action={disconnect} className={styles.action}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton variant="danger" working="Disconnecting…">
            Disconnect
          </SubmitButton>
        </form>
      )}
    </header>
  );
}

/** What it may do with each connector. */
function Levels({ agent, entries }: { agent: Agent; entries: Entry[] }) {
  const rowOf = ({ connector }: Entry) => (
    <Access
      key={connector.service}
      agent={agent}
      connector={connector}
      lead={<ServiceTile service={connector.service} size={32} />}
      title={connector.label}
      about={(part) => aboutOn(agent, part, connector.tools.length)}
    />
  );
  const places = (["hosted", "home-box"] as const).map((place) => ({
    place,
    here: entries.filter(
      ({ connector, isConnected }) => isConnected && connector.runsOn === place,
    ),
  }));
  const later = entries.filter(({ isConnected }) => !isConnected);
  return (
    <>
      {places
        .filter(({ here }) => here.length > 0)
        .map(({ place, here }) => (
          <section key={place} className={styles.section}>
            <SectionHeader
              title={PLACES[place]}
              {...(place === "home-box" && {
                description: "Through your Home Connection.",
              })}
            />
            <Card flush>
              <div className={styles.rows}>{here.map(rowOf)}</div>
            </Card>
          </section>
        ))}
      <div className={styles.more}>
        <p className={`ls-help ${styles.legend}`}>
          {LEVELS.map(({ label, about }) => (
            <span key={label}>
              <strong>{label}</strong> {about}
            </span>
          ))}
        </p>
        <AlwaysAsks connectors={connectedIn(entries)} />
        {later.length > 0 && (
          <Fold
            title={`${later.length} ${later.length === 1 ? "connector" : "connectors"} you haven't connected`}
          >
            <p className={styles.before}>
              It can't use these yet. What you choose counts once you connect
              them.
            </p>
            <div className={`${styles.rows} ${styles.folded}`}>
              {later.map(rowOf)}
            </div>
          </Fold>
        )}
      </div>
    </>
  );
}

/** How many tools that is. A phone says what the level means instead, as it has no room for all levels. */
function aboutOn(agent: Agent, part: Part | undefined, all: number): ReactNode {
  if (!part) return count(all);
  const asks = alwaysAskIn(part).length;
  return (
    <>
      <span className={styles.wide}>
        {count(part.tools.length)}
        {asks > 0 && `, ${asks} always ${asks === 1 ? "asks" : "ask"} you`}
      </span>
      <span className={styles.narrow}>{aboutLevel(agent, part)}</span>
    </>
  );
}

/** How it gets to its tools. */
function Tools({ agent: { id, toolList } }: { agent: Agent }) {
  return (
    <section className={styles.section}>
      <SectionHeader
        title="Its list of tools"
        description="Doesn't change what it may do. With many tools, an agent gets slower and picks the wrong one more often."
      />
      <Card flush>
        <form action={choose}>
          <input type="hidden" name="id" value={id} />
          <ListRow
            lead={<AppIconTile name="" icon="layers" size={32} />}
            title={<span id="tool-list">What it has</span>}
            subtitle={TOOL_LISTS.find(({ value }) => value === toolList)?.about}
            trail={
              <Choice
                name="toolList"
                labelledBy="tool-list"
                options={TOOL_LISTS}
                chosen={toolList}
                sheet={{
                  title: "What its list of tools has",
                  description: "Doesn't change what it may do.",
                }}
              />
            }
          />
        </form>
      </Card>
    </section>
  );
}
