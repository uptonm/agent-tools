import {
  Avatar,
  Button,
  Card,
  CopyField,
  DescriptionList,
  ExternalLinkButton,
  GroupedList,
  InlineCode,
  ListRow,
  StatusIndicator,
  TextLink,
} from "@agent-tools/design-kit";
import { requireOwner } from "../../../auth/clerk";
import { mcpAddress } from "../../../auth/mcp-address";
import { listAgents, listRefusals } from "../../../db/agents";
import { readPause } from "../../../db/pause";
import { listPresets } from "../../../db/presets";
import { Page, Stack } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { SubmitButton } from "../../../design/submit-button";
import { TitledCard } from "../../../design/titled-card";
import { ago } from "../../../server/time";
import { placeRow } from "../../agent-place";
import { Address, Name } from "../../untrusted";
import { listEntries } from "../connectors/entries";
import { disconnect, pause, setPause } from "./actions";
import { addToClaude } from "./add-to-claude";
import styles from "./page.module.css";
import { Paused } from "./paused";
import { type Agent, isIn, isWaiting, itemsOf } from "./permissions";
import { PresetList } from "./presets/preset-list";
import { ReturnsTo } from "./returns-to";
import { Section, Sections } from "./sections";

type Refusal = Awaited<ReturnType<typeof listRefusals>>[number];

export const metadata = { title: "Agents" };

export default async function Agents() {
  const userId = await requireOwner();
  const [agents, refusals, presets, entries, pausedSince] = await Promise.all([
    listAgents(userId),
    listRefusals(userId),
    listPresets(userId),
    listEntries(userId),
    readPause(userId),
  ]);
  const isPaused = pausedSince !== undefined;
  const waiting = agents.filter(isWaiting);
  const allowed = agents.filter(isIn);
  const groups = [
    { title: "Allowed", members: allowed },
    {
      title: "Disconnected",
      members: agents.filter(({ disconnectedAt }) => disconnectedAt),
    },
  ].filter(({ members }) => members.length > 0);
  /** Not the ones that got in later. */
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
      <PageHeader title="Agents">
        {!isPaused && allowed.length > 0 && (
          <form action={pause}>
            <SubmitButton icon="pause" working="Pausing…">
              Pause all agents
            </SubmitButton>
          </form>
        )}
      </PageHeader>
      <Page>
        <Sections>
          {isPaused && <Paused userId={userId} since={pausedSince} />}
          {waiting.length > 0 && (
            <Section
              title="Waiting for you"
              count={waiting.length}
              description={
                isPaused
                  ? "You can let it in now. It starts once you resume."
                  : "Can't use anything until you allow it."
              }
            >
              <Stack>
                {waiting.map((agent) => (
                  <Waiting key={agent.id} agent={agent} />
                ))}
              </Stack>
            </Section>
          )}
          {agents.length === 0 && <Connect isFirst />}
          {groups.length > 0 && (
            <div className={styles.lists}>
              <GroupedList
                groups={groups.map(({ title, members }) => ({
                  title,
                  count: members.length,
                  children: members.map((agent) => (
                    <Row key={agent.id} agent={agent} isPaused={isPaused} />
                  )),
                }))}
              />
              {allowed.length > 0 && (
                <p className={styles.scope}>
                  Pausing one agent leaves other agents, workers and scheduled
                  runs going. A queue worker using that CLI sign-in can still
                  use the tools it needs to finish and report its run. Manage
                  machine sign-ins on{" "}
                  <TextLink inline href="/machines">
                    Machines
                  </TextLink>
                  .
                </p>
              )}
            </div>
          )}
          {stillOut.length > 0 && (
            <Section
              title="Couldn't connect"
              description="These were approved, and they still got nothing."
            >
              <Stack>
                {stillOut.map((refusal) => (
                  <Refused key={refusal.clientId} refusal={refusal} />
                ))}
              </Stack>
            </Section>
          )}
          <PresetList presets={presets} items={itemsOf(entries)} />
          {agents.length > 0 && <Connect />}
        </Sections>
      </Page>
    </>
  );
}

/** One that signed in and may do nothing yet. The owner chooses on its own page. */
const Waiting = ({
  agent: { id, name, returnsTo, approvedAt },
}: {
  agent: Agent;
}) => (
  <Card>
    <div className={styles.who}>
      <Avatar name="Agent" bot size={32} />
      <div>
        <h3>
          <Name text={name} />
        </h3>
        <ReturnsTo address={returnsTo} isWhole />
      </div>
      <span className="ls-time">{ago(approvedAt)}</span>
    </div>
    <div className={styles.buttons}>
      <form action={disconnect}>
        <input type="hidden" name="id" value={id} />
        <SubmitButton size="lg" working="Keeping it out…">
          Don't allow
        </SubmitButton>
      </form>
      <Button size="lg" variant="primary" href={`/agents/${id}`}>
        Choose settings
      </Button>
    </div>
  </Card>
);

function Row({
  agent: { id, name, returnsTo, lastSeenAt, disconnectedAt, pausedAt },
  isPaused,
}: {
  agent: Agent;
  isPaused: boolean;
}) {
  const lastUsed = lastSeenAt ? ago(lastSeenAt) : "Never used";
  const paused = !disconnectedAt && (pausedAt !== null || isPaused);
  const allPauseLabel = pausedAt
    ? "Individually paused"
    : "Paused with all agents";
  return (
    <div className={styles.agentRow}>
      <ListRow
        href={`/agents/${id}`}
        lead={<Avatar name="Agent" bot size={32} />}
        title={<Name text={name} isWhole />}
        subtitle={<ReturnsTo address={returnsTo} isWhole />}
        trail={
          paused ? (
            <StatusIndicator hollow>
              {isPaused ? allPauseLabel : "Paused"}
            </StatusIndicator>
          ) : (
            <span
              className={
                disconnectedAt ? "ls-time" : `ls-time ${styles.lastUsed}`
              }
            >
              {disconnectedAt ? ago(disconnectedAt) : lastUsed}
            </span>
          )
        }
      />
      {!isPaused && !disconnectedAt && (
        <form action={setPause}>
          <input type="hidden" name="id" value={id} />
          <input
            type="hidden"
            name="pause"
            value={pausedAt ? "resume" : "pause"}
          />
          <SubmitButton size="sm" working={pausedAt ? "Resuming…" : "Pausing…"}>
            {pausedAt ? "Resume agent" : "Pause agent"}
          </SubmitButton>
        </form>
      )}
    </div>
  );
}

/** How an agent gets here, in the order that it happens. */
const Connect = ({ isFirst = false }: { isFirst?: boolean }) => (
  <TitledCard title={isFirst ? "Connect your first agent" : "Connect an agent"}>
    <div className={styles.connect}>
      <p>
        Muse, Claude, ChatGPT, or anything else that can use an MCP server. An
        agent chooses its own name, so go by the address next to it: that's
        where your approval went. One that signed in from a machine has no
        address. What's next to it is what it says about itself.
      </p>
      <ol>
        <li>
          <b>Give it this address</b>
          <p>For Claude, one button does it. Claude shows you what it adds.</p>
          <div className={styles.add}>
            <ExternalLinkButton href={addToClaude()}>
              Add to Claude
            </ExternalLinkButton>
          </div>
          <p>For all others, copy it.</p>
          <CopyField label="Address" value={mcpAddress()} />
        </li>
        <li>
          <b>Sign in and approve it</b>
          <p>A page for that opens. It only says who the agent is.</p>
        </li>
        <li>
          <b>Come back here</b>
          <p>
            It waits here and can do nothing yet. Pick a preset, change what you
            like, and press Allow.
          </p>
        </li>
      </ol>
    </div>
  </TitledCard>
);

function Refused({
  refusal: { name, returnsTo, clientId, issuedFor, lastTriedAt },
}: {
  refusal: Refusal;
}) {
  return (
    <Card>
      <DescriptionList
        labelWidth={88}
        items={[
          { label: "Name", value: <Name text={name} /> },
          placeRow(returnsTo),
          { label: "Client ID", value: <Address text={clientId} isWhole /> },
          { label: "Tried", value: ago(lastTriedAt) },
          {
            label: "Why",
            value: issuedFor ? (
              <span>
                Its sign-in is for another server:{" "}
                <Address text={issuedFor} isWhole />
              </span>
            ) : (
              <span>
                Its sign-in doesn't say which server it's for. The agent has to
                send this server's address as <InlineCode>resource</InlineCode>{" "}
                when it signs in.
              </span>
            ),
          },
        ]}
      />
    </Card>
  );
}
