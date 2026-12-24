import {
  Card,
  DescriptionList,
  InlineAlert,
  StatusIndicator,
} from "@agent-tools/design-kit";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { countWeek } from "../../../../db/activity";
import { listAgents } from "../../../../db/agents";
import { readPause } from "../../../../db/pause";
import { listPresets, type Preset } from "../../../../db/presets";
import { Choice } from "../../../../design/choice";
import { PageWithRail } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { ago, agoAfter, dayOf } from "../../../../server/time";
import { Address } from "../../../untrusted";
import { type Entry, listEntries } from "../../connectors/entries";
import { choose, disconnect } from "../actions";
import { SaveAsPreset, StartOver } from "../agent-presets";
import { AlwaysAsks } from "../always-asks";
import { LetIn } from "../let-in";
import { Legend, LevelRow, LevelRows } from "../level-rows";
import { LEVELS } from "../level-words";
import { type Agent, isIn, itemsOf, TOOL_LISTS } from "../levels";
import { Section, Sections } from "../sections";
import { Title } from "../title";
import styles from "./page.module.css";

// Not its name, which an agent can choose so that it looks like another page.
export const metadata = { title: "Agent" };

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
  const [entries, presets] = await Promise.all([
    listEntries(userId),
    listPresets(userId),
  ]);
  const known = { agent, entries, presets };
  return (
    <>
      <PageHeader
        title="Agent"
        parents={[{ label: "Agents", href: "/agents", icon: "bot" }]}
      />
      {isIn(agent) ? (
        <Allowed {...known} userId={userId} />
      ) : (
        <NotIn {...known} />
      )}
    </>
  );
}

interface Known {
  agent: Agent;
  entries: Entry[];
  presets: Preset[];
}

const everyTool = (entries: Entry[]) => (
  <AlwaysAsks connectors={entries.map(({ connector }) => connector)} />
);

/** One that waits, or that the owner disconnected. */
function NotIn({ agent, entries, presets }: Known) {
  const { id, approvedAt, disconnectedAt } = agent;
  return (
    <LetIn
      agentId={id}
      wasIn={disconnectedAt !== null}
      items={itemsOf(entries)}
      presets={presets}
      alwaysAsks={everyTool(entries)}
      about={
        <>
          <Title
            agent={agent}
            status={
              <span className="ls-time">
                {disconnectedAt
                  ? `Disconnected ${agoAfter(disconnectedAt)}`
                  : `Signed in ${agoAfter(approvedAt)}`}
              </span>
            }
          />
          <div className={styles.alert}>
            {disconnectedAt ? (
              <InlineAlert tone="neutral">
                It stays out until you let it back in, even if you approve it at
                sign-in again. It then starts over with what you choose here.
              </InlineAlert>
            ) : (
              <InlineAlert tone="warning">
                It signed in with your account. If you didn't just connect it
                yourself, don't allow it. It chose its own name, so go by the
                address.
              </InlineAlert>
            )}
          </div>
        </>
      }
    />
  );
}

async function Allowed({
  agent,
  entries,
  presets,
  userId,
}: Known & { userId: string }) {
  const { id, returnsTo, allowedAt, lastSeenAt, levels } = agent;
  const [week, pausedSince] = await Promise.all([
    countWeek(userId, id),
    readPause(userId),
  ]);
  const isPaused = pausedSince !== undefined;
  const items = itemsOf(entries);
  const status = isPaused ? (
    <StatusIndicator hollow>Paused</StatusIndicator>
  ) : (
    <StatusIndicator tone="success">Connected</StatusIndicator>
  );
  return (
    <PageWithRail
      top={
        <>
          <Title
            agent={agent}
            // The facts beside it say it where there's room for them.
            status={<span className={styles.narrow}>{status}</span>}
          >
            <form action={disconnect}>
              <input type="hidden" name="id" value={id} />
              <SubmitButton variant="danger" working="Disconnecting…">
                Disconnect
              </SubmitButton>
            </form>
          </Title>
          <Sections>
            <Section
              title="What it may do"
              description={
                isPaused
                  ? "You can change it now. It counts once you resume."
                  : "A change counts from its next call."
              }
            >
              <Legend />
              <LevelRows items={items}>
                {(item) => {
                  const labelId = `level-${item.id}`;
                  const level = levels.get(item.id);
                  return (
                    <form key={item.id} action={choose}>
                      <input type="hidden" name="id" value={id} />
                      <LevelRow
                        item={item}
                        labelId={labelId}
                        level={level ?? "off"}
                        whyNew={level ? undefined : "Off until you turn it on"}
                      >
                        <Choice
                          name={item.id}
                          labelledBy={labelId}
                          options={LEVELS}
                          chosen={level ?? "off"}
                        />
                      </LevelRow>
                    </form>
                  );
                }}
              </LevelRows>
              {everyTool(entries)}
            </Section>
            <Section
              title="Presets"
              description="A preset is copied. Changing one later doesn't change this agent."
            >
              <Card flush>
                <SaveAsPreset agentId={id} items={items} />
                <StartOver
                  agentId={id}
                  levels={levels}
                  items={items}
                  presets={presets}
                />
              </Card>
            </Section>
          </Sections>
        </>
      }
      rail={
        <>
          <TitledCard title="Connection">
            <DescriptionList
              labelWidth={88}
              items={[
                { label: "Status", value: status },
                {
                  label: "Returns to",
                  value: <Address text={returnsTo} isWhole />,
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
                { label: "Asked you", value: week.asked.toLocaleString("en") },
                { label: "Denied", value: week.denied.toLocaleString("en") },
              ]}
            />
          </TitledCard>
          <Tools agent={agent} />
        </>
      }
    />
  );
}

/** How it gets to its tools. */
const Tools = ({ agent: { id, toolList } }: { agent: Agent }) => (
  <Card title={<h2 id="tool-list">Its list of tools</h2>}>
    <form action={choose} className={styles.tools}>
      <input type="hidden" name="id" value={id} />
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
      <p className="ls-help">
        {TOOL_LISTS.find(({ value }) => value === toolList)?.about}. Doesn't
        change what it may do. With many tools, an agent gets slower and picks
        the wrong one more often.
      </p>
    </form>
  </Card>
);
