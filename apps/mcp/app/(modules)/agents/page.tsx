import {
  Button,
  Card,
  Icon,
  InlineAlert,
  ListRow,
  TextLink,
} from "@agent-tools/design-kit";
import { loadApi } from "../../../access/api-catalog";
import { requireOwner } from "../../../auth/clerk";
import { listEntries } from "../../../connectors/entries";
import { listAgentProfiles, profileName } from "../../../db/agent-profiles";
import { isCliClient, listAgents, listRefusals } from "../../../db/agents";
import { readPause, readSignInPause } from "../../../db/pause";
import { Page, SidePanel } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { SubmitButton } from "../../../design/submit-button";
import { ago, agoAfter } from "../../../server/time";
import { Name } from "../../untrusted";
import { SearchShortcut } from "../guided-search";
import { livePage } from "../live-page";
import { countApiAccess } from "./access-api";
import { AccessOverview } from "./access-summary";
import { disconnect, pause, pauseSignIns } from "./actions";
import { Connect } from "./connect";
import { AgentDirectory, type DirectoryEntry } from "./directory";
import { Identity, IdentityMark, ProfileName } from "./identity";
import { AgentState, IndividualPause } from "./pause-controls";
import { Paused } from "./paused";
import { type Agent, isIn, isWaiting, itemsOf } from "./permissions";
import { RecentAccess } from "./recent-access";
import { ReturnsTo } from "./returns-to";
import styles from "./roster.module.css";

export const metadata = { title: "Agents" };

async function Agents() {
  const userId = await requireOwner();
  const [agents, refusals, entries, combinedSince, signInsSince, profiles] =
    await Promise.all([
      listAgents(userId),
      listRefusals(userId),
      listEntries(userId),
      readPause(userId),
      readSignInPause(userId),
      listAgentProfiles(userId),
    ]);
  const allPaused = !!combinedSince || !!signInsSince;
  const waiting = agents.filter(isWaiting);
  const roster = agents.filter(isIn);
  const paused = allPaused
    ? roster.length
    : roster.filter(({ pausedAt }) => pausedAt).length;
  const items = itemsOf(entries);
  const apis = (
    await Promise.all(
      entries
        .filter(({ isConnected }) => isConnected)
        .map(({ connector }) => loadApi(connector)?.catch(() => undefined)),
    )
  ).filter((api) => api !== undefined);
  const stillOut = refusals.filter(
    ({ clientId, lastTriedAt }) =>
      !agents.some(
        (agent) =>
          agent.clientId === clientId &&
          agent.lastSeenAt &&
          agent.lastSeenAt > lastTriedAt,
      ),
  );
  const rows: DirectoryEntry[] = agents.flatMap((agent): DirectoryEntry[] => {
    const machine = isCliClient(agent.clientId);
    const profile = profiles.get(agent.id);
    const identity = {
      name: profile?.displayName
        ? [profile.displayName, agent.name].join(" ")
        : agent.name,
      address: agent.returnsTo,
      type: machine ? ("machine" as const) : ("web" as const),
    };
    if (isWaiting(agent))
      return [
        {
          ...identity,
          status: "waiting",
          row: <Waiting key={agent.id} agent={agent} />,
        },
      ];
    if (!isIn(agent) && !agent.disconnectedAt) return [];
    return [
      {
        ...identity,
        status: agent.disconnectedAt
          ? "disconnected"
          : allPaused || agent.pausedAt
            ? "paused"
            : "active",
        row:
          machine || agent.disconnectedAt ? (
            <ListRow
              key={agent.id}
              href={`/agents/${agent.id}`}
              title={<ProfileName name={agent.name} profile={profile} />}
              subtitle={<ReturnsTo address={agent.returnsTo} isWhole />}
              lead={
                <IdentityMark
                  decorative
                  origin={agent.returnsTo}
                  name={profileName(agent.name, profile)}
                  picture={profile?.picture}
                />
              }
              trail={
                agent.disconnectedAt ? (
                  `Disconnected ${agoAfter(agent.disconnectedAt)}`
                ) : (
                  <AgentState agent={agent} allPaused={allPaused} />
                )
              }
            />
          ) : (
            <article key={agent.id} data-list-row className={styles.profile}>
              <header data-list-title>
                <TextLink href={`/agents/${agent.id}`}>
                  <Identity agent={agent} profile={profile} />
                </TextLink>
                <div className={styles.lastUsed}>
                  <AgentState agent={agent} allPaused={allPaused} />
                  <span>
                    Last used ·{" "}
                    {agent.lastSeenAt ? ago(agent.lastSeenAt) : "Never"}
                  </span>
                </div>
              </header>
              <AccessOverview
                items={items.filter((item) => !item.machineOnly)}
                api={Object.fromEntries(
                  apis.map((api) => [
                    api.toolbox.service,
                    countApiAccess(api, agent.permissions),
                  ]),
                )}
                permissions={agent.permissions}
                paused={allPaused || !!agent.pausedAt}
              />
              {!allPaused && (
                <footer>
                  <IndividualPause agent={agent} />
                </footer>
              )}
            </article>
          ),
      },
    ];
  });
  for (const refusal of stillOut) {
    rows.push({
      name: refusal.name,
      address: refusal.returnsTo,
      status: "failed",
      type: "web",
      row: (
        <ListRow
          key={refusal.clientId}
          href={`/agents/failed?${new URLSearchParams({ client: refusal.clientId })}`}
          title={<Name text={refusal.name} isWhole />}
          subtitle={<ReturnsTo address={refusal.returnsTo} isWhole />}
          lead={<IdentityMark decorative origin={refusal.returnsTo} />}
          trail={`Sign-in failed · ${ago(refusal.lastTriedAt)}`}
        />
      ),
    });
  }
  return (
    <>
      <PageHeader title="Agents">
        {rows.length > 0 && <SearchShortcut noun="agent" />}
        <Button href="/agents/connect" size="sm" icon="plus">
          Connect
        </Button>
      </PageHeader>
      <Page isWide>
        <div data-flat-workspace className={styles.page}>
          {signInsSince && (
            <InlineAlert tone="warning" title="All agent sign-ins are paused">
              {combinedSince
                ? "The combined pause is also on. Resuming sign-ins here keeps agents and the queue held by that pause."
                : "Queue workers keep running and can pick up new work. Resuming sign-ins keeps individual pauses and permissions."}
            </InlineAlert>
          )}

          <div className={styles.layout}>
            <div className={styles.directory} data-search-layout>
              <AgentDirectory entries={rows}>
                <header className={styles.masthead}>
                  <div>
                    <p>
                      {waiting.length > 0 && `${waiting.length} waiting · `}
                      {roster.length - paused} active · {paused} paused
                    </p>
                  </div>
                  <div className={styles.actions}>
                    <form action={pauseSignIns}>
                      <input
                        type="hidden"
                        name="pause"
                        value={signInsSince ? "resume" : "pause"}
                      />
                      <SubmitButton
                        size="sm"
                        variant="ghost"
                        icon={signInsSince ? "play" : "pause"}
                        working={signInsSince ? "Resuming…" : "Pausing…"}
                      >
                        {signInsSince
                          ? "Resume all sign-ins"
                          : "Pause all sign-ins"}
                      </SubmitButton>
                    </form>
                  </div>
                </header>
              </AgentDirectory>
              {!agents.length && <Connect isFirst />}
            </div>
            <SidePanel title="Queue and activity">
              <div id="agent-details" className={styles.rail}>
                <Card>
                  <section className={styles.queue}>
                    <header className={styles.sectionHead}>
                      <h2>
                        <Icon name="laptop" size={16} /> Queue workers
                      </h2>
                      <span>Machine access</span>
                    </header>
                    <p>
                      T3 workers run on signed-in machines. The queue can start
                      work while only agent sign-ins are paused.
                    </p>
                    {combinedSince && (
                      <InlineAlert tone="warning" title="Combined pause is on">
                        New starts, worker replies, and merges are held. Already
                        running workers can keep working.
                      </InlineAlert>
                    )}
                    <div className={styles.actions}>
                      <TextLink href="/machines">Machines</TextLink>
                      <TextLink href="/tasks">Tasks</TextLink>
                    </div>
                    {!combinedSince && (
                      <form action={pause}>
                        <SubmitButton size="sm" icon="pause" working="Pausing…">
                          Pause agents and queue
                        </SubmitButton>
                      </form>
                    )}
                  </section>
                </Card>
                {combinedSince && (
                  <Paused userId={userId} since={combinedSince} />
                )}
                <RecentAccess userId={userId} />
              </div>
            </SidePanel>
          </div>
        </div>
      </Page>
    </>
  );
}

function Waiting({ agent }: { agent: Agent }) {
  return (
    <Card>
      <section className={styles.decision}>
        <header className={styles.sectionHead}>
          <h2>
            <Icon name="inbox" size={16} /> Waiting for your decision
          </h2>
          <span>Signed in {agoAfter(agent.approvedAt)}</span>
        </header>
        <div className={styles.decisionBody}>
          <Identity agent={agent} />
          <div className={styles.actions}>
            <Button size="sm" variant="primary" href={`/agents/${agent.id}`}>
              Choose settings
            </Button>
            <form action={disconnect}>
              <input type="hidden" name="id" value={agent.id} />
              <SubmitButton size="sm" variant="ghost" working="Declining…">
                Decline
              </SubmitButton>
            </form>
          </div>
        </div>
        <p>
          This sign-in has all tools Off. Allowing it applies the settings you
          choose to this sign-in only.
        </p>
      </section>
    </Card>
  );
}

export default livePage("agents", Agents);
