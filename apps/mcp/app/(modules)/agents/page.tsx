import {
  Avatar,
  Card,
  CopyField,
  DescriptionList,
  GroupedList,
  InlineCode,
  ListRow,
  SectionHeader,
} from "@agent-tools/design-kit";
import { requireOwner } from "../../../auth/clerk";
import { mcpAddress } from "../../../auth/mcp-address";
import { connectedConnectors } from "../../../connected";
import { listAgents, listRefusals } from "../../../db/agents";
import { Page, Stack } from "../../../design/page";
import { PageHeader } from "../../../design/page-header";
import { TitledCard } from "../../../design/titled-card";
import { offeredConnectors } from "../../../offered";
import { ago } from "../../../time";
import { Untrusted } from "../../untrusted";
import { Defaults } from "./defaults";
import { type Agent, isIn, isWaiting } from "./levels";
import { NewAgent } from "./new-agent";
import styles from "./page.module.css";
import { ReturnsTo } from "./returns-to";

type Refusal = Awaited<ReturnType<typeof listRefusals>>[number];

export const metadata = { title: "Agents" };

export default async function Agents() {
  const userId = await requireOwner();
  const [agents, refusals, offered, connected] = await Promise.all([
    listAgents(userId),
    listRefusals(userId),
    offeredConnectors(userId),
    connectedConnectors(userId),
  ]);
  const waiting = agents.filter(isWaiting);
  const groups = [
    { title: "Allowed", members: agents.filter(isIn) },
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
      <PageHeader title="Agents" />
      <Page>
        <div className={styles.sections}>
          {waiting.length > 0 && (
            <section>
              <SectionHeader
                title="Waiting for you"
                count={waiting.length}
                description="Can't use anything until you allow it."
              />
              <Stack>
                {waiting.map((agent) => (
                  <NewAgent key={agent.id} agent={agent}>
                    <Defaults offered={offered} connected={connected} />
                  </NewAgent>
                ))}
              </Stack>
            </section>
          )}
          {groups.length > 0 && (
            <div className={styles.lists}>
              <GroupedList
                groups={groups.map(({ title, members }) => ({
                  title,
                  count: members.length,
                  children: members.map((agent) => (
                    <Row key={agent.id} agent={agent} />
                  )),
                }))}
              />
            </div>
          )}
          {stillOut.length > 0 && (
            <section>
              <SectionHeader
                title="Couldn't connect"
                description="You approved these, and they still got nothing."
              />
              <Stack>
                {stillOut.map((refusal) => (
                  <Refused key={refusal.clientId} refusal={refusal} />
                ))}
              </Stack>
            </section>
          )}
          <TitledCard title="Connect an agent">
            <div className={styles.connect}>
              <p>
                Tell Muse, Claude, ChatGPT or another agent to use this MCP
                server. It opens a page where you sign in and approve it. Then
                it waits here until you allow it.
              </p>
              <CopyField label="Address" value={mcpAddress()} />
              <p>
                An agent chooses its own name, and anyone can choose any name.
                Go by the address next to it: that's where your approval went.
              </p>
            </div>
          </TitledCard>
        </div>
      </Page>
    </>
  );
}

function Row({
  agent: { id, name, returnsTo, lastSeenAt, disconnectedAt },
}: {
  agent: Agent;
}) {
  const lastUsed = lastSeenAt ? ago(lastSeenAt) : "Never used";
  return (
    <ListRow
      href={`/agents/${id}`}
      lead={<Avatar name="Agent" bot size={32} />}
      title={<Untrusted text={name} />}
      subtitle={<ReturnsTo address={returnsTo} />}
      trail={
        <span className="ls-time">
          {disconnectedAt ? ago(disconnectedAt) : lastUsed}
        </span>
      }
    />
  );
}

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
          { label: "Name", value: <Untrusted text={name} /> },
          { label: "Returns to", value: <Untrusted text={returnsTo} /> },
          { label: "Client ID", value: <Untrusted text={clientId} /> },
          { label: "Tried", value: ago(lastTriedAt) },
          {
            label: "Why",
            value: issuedFor ? (
              <span>
                Its sign-in is for another server:{" "}
                <Untrusted text={issuedFor} />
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
