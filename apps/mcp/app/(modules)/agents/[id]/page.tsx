import {
  Card,
  DescriptionList,
  InlineAlert,
  InlineCode,
} from "@agent-tools/design-kit";
import { agentNameSchema } from "@agent-tools/internal";
import { notFound } from "next/navigation";
import { z } from "zod";
import { loadApi } from "../../../../access/api-catalog";
import { requireOwner } from "../../../../auth/clerk";
import { countWeek } from "../../../../db/activity";
import { listAgentAccess } from "../../../../db/agent-access";
import { isCliClient, listAgents } from "../../../../db/agents";
import { readPause, readSignInPause } from "../../../../db/pause";
import { listPresets } from "../../../../db/presets";
import { Choice } from "../../../../design/choice";
import { Page } from "../../../../design/page";
import { PageHeader } from "../../../../design/page-header";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { ago, agoAfter, dayOf } from "../../../../server/time";
import { placeRow } from "../../../agent-place";
import { Name } from "../../../untrusted";
import { type Entry, listEntries } from "../../connectors/entries";
import { countApiAccess } from "../access-api";
import { AccessOverview, accessFor } from "../access-summary";
import { choose, disconnect } from "../actions";
import { AgentPermissions } from "../agent-permissions";
import { SaveAsPreset, StartOver } from "../agent-presets";
import {
  apiPresetOf,
  PRESET_CHANGED,
  type ShownPreset,
  showPresets,
} from "../api-preset";
import { groupsFor, pathFor, settingFor } from "../api-tools/model";
import { LetIn } from "../let-in";
import { AgentState, IndividualPause } from "../pause-controls";
import { type Agent, isIn, itemsOf, TOOL_LISTS } from "../permissions";
import { RecentAccess } from "../recent-access";
import roster from "../roster.module.css";
import { Section } from "../sections";
import { Title } from "../title";
import styles from "./page.module.css";

/** Only a name that could be one from the CLI goes into a command for the owner to copy. */
const safeName = (name: string) =>
  agentNameSchema.safeParse(name).success ? name : "<name>";

// Not its name, which an agent can choose so that it looks like another page.
export const metadata = { title: "Agent" };

/**
 * One agent: who it is, and what it may do. `?tool=github_merge_pr#github_merge_pr`
 * leads to one tool, and `?open=github` opens a row without scripts.
 */
export default async function AgentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ open?: string; tool?: string; problem?: string }>;
}) {
  const userId = await requireOwner();
  const { data: id } = z.uuid().safeParse((await params).id);
  const agent = (await listAgents(userId)).find((each) => each.id === id);
  if (!agent) notFound();
  const [entries, presets] = await Promise.all([
    listEntries(userId),
    listPresets(userId),
  ]);
  const offered = entries.map(({ connector }) => connector);
  const known = {
    agent,
    entries,
    presets: await showPresets(offered, presets),
  };
  const wanted = await searchParams;
  return (
    <>
      <PageHeader
        title="Agent settings"
        parents={[{ label: "Agents", href: "/agents", icon: "bot" }]}
      />
      {isIn(agent) ? (
        <Allowed {...known} userId={userId} wanted={wanted} />
      ) : isCliClient(agent.clientId) ? (
        <OutOfItsMachine agent={agent} />
      ) : (
        <NotIn {...known} problem={wanted.problem} />
      )}
    </>
  );
}

interface Known {
  agent: Agent;
  entries: Entry[];
  presets: ShownPreset[];
}

/**
 * One that signed in with the CLI on a machine, and is out. Nothing here lets
 * it back in: its sign-in was deleted with it, because nobody knows who has
 * that token by now. It asks again from its machine, as the first time.
 */
function OutOfItsMachine({ agent }: { agent: Agent }) {
  const { name, disconnectedAt, approvedAt } = agent;
  return (
    <Page>
      <Title
        agent={agent}
        status={
          <span className="ls-time">
            {disconnectedAt
              ? `Disconnected ${agoAfter(disconnectedAt)}`
              : `Asked ${agoAfter(approvedAt)}`}
          </span>
        }
      />
      <div className={styles.alert}>
        <InlineAlert tone="neutral" title="It's out, and its sign-in is gone">
          To let it in again, run{" "}
          <InlineCode>{`agent-tools agent add ${safeName(name)}`}</InlineCode>{" "}
          where it runs. It then asks you with a new sign-in, and you pick what
          it may do. Its old one never works again.
        </InlineAlert>
      </div>
    </Page>
  );
}

/** One that waits, or that the owner disconnected. */
function NotIn({
  agent,
  entries,
  presets,
  problem,
}: Known & { problem?: string | undefined }) {
  const { id, disconnectedAt } = agent;
  return (
    <LetIn
      agentId={id}
      wasIn={disconnectedAt !== null}
      items={itemsOf(entries)}
      presets={presets}
      about={
        <>
          <Title
            agent={agent}
            status={
              <span className="ls-time">
                {disconnectedAt
                  ? `Disconnected ${agoAfter(disconnectedAt)}`
                  : "Waiting for your decision"}
              </span>
            }
          />
          <div className={styles.alert}>
            {problem === "preset" && (
              <InlineAlert tone="danger">{PRESET_CHANGED}</InlineAlert>
            )}
            {disconnectedAt ? (
              <InlineAlert tone="neutral">
                It stays out until you let it back in, even if you approve it at
                sign-in again. It then starts over with what you choose here.
              </InlineAlert>
            ) : (
              <InlineAlert tone="warning">
                This sign-in has no access yet. If you just connected it, check
                its return address before you allow it. Only this sign-in will
                get the permissions you choose below.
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
  wanted: { open, tool },
}: Known & { userId: string; wanted: { open?: string; tool?: string } }) {
  const { id, returnsTo, allowedAt, lastSeenAt, permissions, pausedAt } = agent;
  const [week, combinedSince, signInsSince, [lastChange], { lines, snapshot }] =
    await Promise.all([
      countWeek(userId, id),
      readPause(userId),
      readSignInPause(userId),
      listAgentAccess(userId, id, true),
      apiPresetOf(
        entries.map(({ connector }) => connector),
        permissions,
      ),
    ]);
  const allPaused = !!combinedSince || !!signInsSince;
  const isPaused = allPaused || !!pausedAt;
  const onMachine = isCliClient(agent.clientId);
  const workerCanCall = !combinedSince && isPaused && onMachine;
  const apiItems = await Promise.all(
    entries.map(async ({ connector }) => {
      const loaded = await loadApi(connector)?.catch(() => undefined);
      if (!loaded) return undefined;
      const groups = groupsFor(loaded, permissions);
      return {
        service: connector.service,
        href: pathFor(id, connector.service),
        tools: loaded.tools.length,
        groups: groups.length,
        on: groups.filter((group) =>
          group.calls.some(
            (call) => settingFor(permissions, call, group.mostIs) !== "off",
          ),
        ).length,
        pending: groups.reduce((sum, { pending }) => sum + pending.length, 0),
        access: countApiAccess(loaded, permissions),
      };
    }),
  );
  const allItems = itemsOf(entries);
  const items = allItems
    .filter(({ machineOnly }) => !machineOnly || onMachine)
    .map((item) => ({
      ...item,
      api:
        item.id === item.service
          ? apiItems.find((api) => api?.service === item.service)
          : undefined,
    }));
  const status = <AgentState agent={agent} allPaused={allPaused} />;
  const api = Object.fromEntries(
    apiItems.flatMap((item) => (item ? [[item.service, item.access]] : [])),
  );
  const selected = tool
    ? items.find((item) => item.tools.some(({ name }) => name === tool))
    : open !== undefined
      ? items.find((item) => item.id === open)
      : items.find((item) => {
          if (!item.isAvailable) return false;
          const { posture } = accessFor(item, permissions, api[item.id]);
          return posture.allow > 0 || posture.ask > 0;
        });
  return (
    <Page isWide>
      <div className={roster.page}>
        <div className={styles.profile}>
          <Title agent={agent} status={status} />
          <p>
            <span>
              Signed in <strong>{dayOf(agent.approvedAt)}</strong>
            </span>
            <span>
              Last used{" "}
              <strong>{lastSeenAt ? ago(lastSeenAt) : "Never"}</strong>
            </span>
          </p>
        </div>
        <div className={roster.layout}>
          <div className={roster.stack}>
            <TitledCard
              title={isPaused ? "Access when resumed" : "Effective access"}
            >
              <div className={styles.access}>
                {isPaused && (
                  <p className="ls-help">
                    {workerCanCall
                      ? "Tool calls are paused. A queue worker can still make calls scoped to its run."
                      : "Tool calls are paused. This sign-in keeps its permissions."}
                  </p>
                )}
                <AccessOverview
                  items={items}
                  permissions={permissions}
                  paused={false}
                  api={api}
                />
              </div>
            </TitledCard>
            <Section title="Permissions by service">
              <AgentPermissions
                key={JSON.stringify([id, open, tool])}
                agentId={id}
                permissions={permissions}
                items={items}
                open={selected?.id}
                chosen={tool}
                api={api}
              />
            </Section>
          </div>
          <aside className={`${roster.rail} ${styles.rail}`}>
            <RecentAccess userId={userId} agentId={id} />
            <TitledCard title="Sign-in details">
              <div className={styles.facts}>
                <DescriptionList
                  items={[
                    { label: "Client", value: onMachine ? "CLI" : "MCP" },
                    {
                      label: "Allowed",
                      value: allowedAt ? dayOf(allowedAt) : "Never",
                    },
                    {
                      label: "Permissions last changed by",
                      value: lastChange ? (
                        <span>
                          {lastChange.actor ? (
                            <Name text={lastChange.actor} />
                          ) : (
                            "You"
                          )}{" "}
                          · {ago(lastChange.createdAt)}
                        </span>
                      ) : (
                        "No recorded change"
                      ),
                    },
                  ]}
                />
                <p className="ls-help">
                  A preset sets the starting permissions for this sign-in.
                </p>
                <div className={styles.buttons}>
                  <StartOver
                    agentId={id}
                    permissions={permissions}
                    items={allItems}
                    presets={presets}
                    apiBefore={{ lines, snapshot }}
                  />
                  <SaveAsPreset agentId={id} />
                </div>
                <details className={styles.address}>
                  <summary>
                    {onMachine ? "Reported origin" : "Return address"}
                  </summary>
                  {placeRow(returnsTo).value}
                </details>
              </div>
            </TitledCard>
            <TitledCard title="Access controls">
              <p className="ls-help">
                Pausing keeps this sign-in’s permissions. Disconnecting removes
                its access.
              </p>
              <div className={styles.controls}>
                {!allPaused && <IndividualPause agent={agent} />}
                <form action={disconnect}>
                  <input type="hidden" name="id" value={id} />
                  <SubmitButton
                    variant="danger"
                    size="sm"
                    working="Disconnecting…"
                  >
                    Disconnect
                  </SubmitButton>
                </form>
              </div>
            </TitledCard>
            <TitledCard title="This week">
              <DescriptionList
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
            <Tools agent={agent} />
          </aside>
        </div>
      </div>
    </Page>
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
