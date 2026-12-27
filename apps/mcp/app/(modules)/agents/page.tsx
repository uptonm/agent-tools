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
import { isCliClient, listAgents, listRefusals } from "../../../db/agents";
import { readPause, readSignInPause } from "../../../db/pause";
import { Page } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { SubmitButton } from "../../../design/submit-button";
import { ago, agoAfter } from "../../../server/time";
import { Name } from "../../untrusted";
import { listEntries } from "../connectors/entries";
import { countApiAccess } from "./access-api";
import { AccessOverview } from "./access-summary";
import { disconnect, pause, pauseSignIns } from "./actions";
import { Connect } from "./connect";
import { Identity, IdentityMark } from "./identity";
import { AgentState, IndividualPause } from "./pause-controls";
import { Paused } from "./paused";
import { type Agent, isIn, isWaiting, itemsOf } from "./permissions";
import { RecentAccess } from "./recent-access";
import { ReturnsTo } from "./returns-to";
import styles from "./roster.module.css";

export const metadata = { title: "Agents" };

export default async function Agents() {
  const userId = await requireOwner();
  const [agents, refusals, entries, combinedSince, signInsSince] =
    await Promise.all([
      listAgents(userId),
      listRefusals(userId),
      listEntries(userId),
      readPause(userId),
      readSignInPause(userId),
    ]);
  const allPaused = !!combinedSince || !!signInsSince;
  const waiting = agents.filter(isWaiting);
  const allowed = agents.filter(isIn);
  const web = allowed.filter((agent) => !isCliClient(agent.clientId));
  const cli = allowed.filter((agent) => isCliClient(agent.clientId));
  const disconnected = agents.filter(
    (agent) => agent.disconnectedAt && !isCliClient(agent.clientId),
  );
  const disconnectedCli = agents.filter(
    (agent) => agent.disconnectedAt && isCliClient(agent.clientId),
  );
  const roster = web.length ? web : cli;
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
  return (
    <>
      <PageHeader title="Agents" isRepeated />
      <Page isWide>
        <div className={styles.page}>
          <header className={styles.masthead}>
            <div>
              <h1 className="ls-h1">Agent access</h1>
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
                  icon={signInsSince ? "play" : "pause"}
                  working={signInsSince ? "Resuming…" : "Pausing…"}
                >
                  {signInsSince ? "Resume all sign-ins" : "Pause all sign-ins"}
                </SubmitButton>
              </form>
              <Button href="/agents/connect" size="sm" icon="plus">
                Connect
              </Button>
            </div>
          </header>
          {signInsSince && (
            <InlineAlert tone="warning" title="All agent sign-ins are paused">
              {combinedSince
                ? "The combined pause is also on. Resuming sign-ins here keeps agents and the queue held by that pause."
                : "Queue workers keep running and can pick up new work. Resuming sign-ins keeps individual pauses and permissions."}
            </InlineAlert>
          )}
          <div className={styles.layout}>
            <div className={styles.stack}>
              {waiting.map((agent) => (
                <Waiting key={agent.id} agent={agent} />
              ))}
              {web.length > 0 && (
                <section className={styles.stack}>
                  <header className={styles.sectionHead}>
                    <h2>Signed-in agents</h2>
                    <span>{web.length} allowed</span>
                  </header>
                  <div className={styles.cards}>
                    {web.map((agent) => (
                      <Card key={agent.id}>
                        <article className={styles.profile}>
                          <header>
                            <TextLink href={`/agents/${agent.id}`}>
                              <Identity agent={agent} />
                            </TextLink>
                            <AgentState agent={agent} allPaused={allPaused} />
                          </header>
                          <AccessOverview
                            items={items.filter(
                              (item) =>
                                !item.machineOnly ||
                                isCliClient(agent.clientId),
                            )}
                            api={Object.fromEntries(
                              apis.map((api) => [
                                api.toolbox.service,
                                countApiAccess(api, agent.permissions),
                              ]),
                            )}
                            permissions={agent.permissions}
                            paused={allPaused || !!agent.pausedAt}
                          />
                          <footer>
                            <span>
                              Last used ·{" "}
                              {agent.lastSeenAt
                                ? ago(agent.lastSeenAt)
                                : "Never"}
                            </span>
                            {!allPaused && <IndividualPause agent={agent} />}
                          </footer>
                        </article>
                      </Card>
                    ))}
                  </div>
                </section>
              )}
              {!agents.length && <Connect isFirst />}
              {(disconnected.length > 0 || stillOut.length > 0) && (
                <section className={styles.stack}>
                  <h2>Other sign-ins</h2>
                  <Card flush>
                    {disconnected.map((agent) => (
                      <ListRow
                        key={agent.id}
                        href={`/agents/${agent.id}`}
                        title={<Name text={agent.name} isWhole />}
                        subtitle={
                          <ReturnsTo address={agent.returnsTo} isWhole />
                        }
                        lead={<IdentityMark origin={agent.returnsTo} />}
                        trail={
                          agent.disconnectedAt &&
                          `Disconnected ${agoAfter(agent.disconnectedAt)}`
                        }
                      />
                    ))}
                    {stillOut.map((refusal) => (
                      <ListRow
                        key={refusal.clientId}
                        href={`/agents/failed?${new URLSearchParams({ client: refusal.clientId })}`}
                        title={<Name text={refusal.name} isWhole />}
                        subtitle={
                          <ReturnsTo address={refusal.returnsTo} isWhole />
                        }
                        lead={<IdentityMark origin={refusal.returnsTo} />}
                        trail={`Sign-in failed · ${ago(refusal.lastTriedAt)}`}
                      />
                    ))}
                  </Card>
                </section>
              )}
              {cli.length + disconnectedCli.length > 0 && (
                <section className={styles.stack}>
                  <h2>Agents signed in from machines</h2>
                  <Card flush>
                    {[...cli, ...disconnectedCli].map((agent) => (
                      <ListRow
                        key={agent.id}
                        href={`/agents/${agent.id}`}
                        title={<Name text={agent.name} isWhole />}
                        subtitle={
                          <ReturnsTo address={agent.returnsTo} isWhole />
                        }
                        lead={<IdentityMark origin={agent.returnsTo} />}
                        trail={
                          agent.disconnectedAt ? (
                            `Disconnected ${agoAfter(agent.disconnectedAt)}`
                          ) : (
                            <AgentState agent={agent} allPaused={allPaused} />
                          )
                        }
                      />
                    ))}
                  </Card>
                </section>
              )}
            </div>
            <aside className={styles.rail}>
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
            </aside>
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
