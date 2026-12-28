import { Badge, Button, Card, Icon, TextLink } from "@agent-tools/design-kit";
import type {
  Connector,
  ConnectorGrant,
  ConnectorInspection,
} from "@agent-tools/internal";
import type { ReactNode } from "react";
import { hasServerApp } from "../../../../connect/saved";
import { inspect, missingGrants } from "../../../../connectors/inspection";
import {
  type ConnectorAgent,
  prefixOf,
  readUsage,
  type Usage,
} from "../../../../connectors/usage";
import { listCalls } from "../../../../db/activity";
import { SubmitButton } from "../../../../design/submit-button";
import { TitledCard } from "../../../../design/titled-card";
import { agoAfter } from "../../../../server/time";
import { titleOf } from "../../../../services/words";
import { count } from "../../../../texts/hidden";
import { AgentPlace } from "../../../agent-place";
import { Name } from "../../../untrusted";
import { reauthorize } from "../actions";
import { AgentMark } from "../marks";
import { Coverage, StateBadge } from "../signals";
import styles from "./impact.module.css";
import { LookAgain } from "./look-again";

const LATEST = 4;
const joinNames = new Intl.ListFormat("en");
const grantNames = (grants: readonly { label: string; level?: string }[]) =>
  joinNames.format(
    grants.map(({ label, level }) => (level ? `${label} (${level})` : label)),
  );

/** Keep a failed grant and its repair action visible even when the owner has
 * expanded a long tool list. Inspection is shared with State and Account. */
export async function ConnectorRepair({
  connector,
  userId,
}: {
  connector: Connector;
  userId: string;
}) {
  const inspection = await inspect(connector, userId);
  const { permissions } = inspection;
  const missing = missingGrants(inspection);
  if (!permissions || !missing.length) return null;
  return (
    <Repair
      connector={connector}
      permissions={permissions}
      missing={missing}
      blocked={new Set(missing.flatMap(({ tools }) => tools)).size}
    />
  );
}

export async function ConnectorImpact({
  connector,
  userId,
}: {
  connector: Connector;
  userId: string;
}) {
  const [inspection, usageOf, calls] = await Promise.all([
    inspect(connector, userId),
    readUsage(userId),
    listCalls(userId, {
      connectors: [prefixOf(connector)],
      callsOnly: true,
      limit: LATEST,
    }),
  ]);
  const usage = await usageOf(connector);
  const { permissions } = inspection;
  const missing = missingGrants(inspection);
  const blocked = new Set(missing.flatMap(({ tools }) => tools));
  const title = (name: string) =>
    usage.names.get(name)?.title ?? titleOf(connector.service, name);
  return (
    <>
      {permissions && permissions.grants.length > 0 && (
        <PermissionDiff
          grants={permissions.grants}
          missing={missing}
          blocked={blocked}
          toolTitle={title}
        />
      )}
      <RecentCalls calls={calls} missing={missing} toolTitle={title} />
      <AgentAccess usage={usage} blocked={blocked} toolTitle={title} />
    </>
  );
}

function Repair({
  connector,
  permissions,
  missing,
  blocked,
}: {
  connector: Connector;
  permissions: ConnectorInspection;
  missing: readonly ConnectorGrant[];
  blocked: number;
}) {
  const { approvalPage, approvalGrants, canApproveAll, oauthRepair } =
    permissions;
  const { label } = connector;
  const needed = grantNames(missing);
  const pending = approvalGrants?.length
    ? grantNames(approvalGrants)
    : undefined;
  const matches =
    approvalGrants?.length === missing.length &&
    missing.every(({ label, level }) =>
      approvalGrants.some(
        (grant) => grant.label === label && grant.level === level,
      ),
    );
  let action: ReactNode;
  let instruction: string;
  if (oauthRepair && hasServerApp(connector)) {
    instruction = `Approve ${needed} in ${label}. Existing permissions carry over.`;
    action = (
      <form action={reauthorize}>
        <LookAgain />
        <input type="hidden" name="service" value={connector.service} />
        <input
          type="hidden"
          name="scopes"
          value={oauthRepair.scopes.join(" ")}
        />
        <SubmitButton variant="primary" working="Opening…" iconEnd="external">
          Reauthorize
        </SubmitButton>
      </form>
    );
  } else if (approvalPage && approvalGrants === undefined) {
    instruction = `Enable ${needed} in ${label}.`;
    action = (
      <ProviderApproval href={approvalPage}>Reauthorize</ProviderApproval>
    );
  } else if (approvalPage && pending) {
    instruction = matches
      ? `Approve ${pending} in ${label}.`
      : `Missing ${needed}. ${label} is asking you to approve ${pending} together.`;
    action = (
      <ProviderApproval href={approvalPage}>
        {matches ? "Reauthorize" : "Review permissions"}
      </ProviderApproval>
    );
  } else {
    instruction = approvalGrants
      ? `Ask the app owner to enable ${needed} in ${label}.`
      : `Missing ${needed}. Open this page again to check which permissions ${label} can offer.`;
  }
  return (
    <section
      id="permissions"
      aria-labelledby="restore-title"
      className={styles.repair}
    >
      <Card>
        <div>
          <h2 id="restore-title">
            {action && blocked > 0 && canApproveAll !== false
              ? `Restore access to ${count(blocked, "tool")}`
              : "Missing permissions"}
          </h2>
          <p>{instruction} Existing agent access settings still apply.</p>
        </div>
        {action}
      </Card>
    </section>
  );
}

function ProviderApproval({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <span>
      <LookAgain />
      <Button href={href} iconEnd="external" variant="primary">
        {children}
      </Button>
    </span>
  );
}

function ToolNames({ tools }: { tools: readonly string[] }) {
  const shown = tools.slice(0, 3);
  const rest = tools.slice(shown.length);
  return (
    <>
      {shown.join(" · ")}
      {rest.length > 0 && (
        <details className={styles.more}>
          <summary>{count(rest.length, "more tool")}</summary>
          {rest.join(" · ")}
        </details>
      )}
    </>
  );
}

function PermissionDiff({
  grants,
  missing,
  blocked,
  toolTitle,
}: {
  grants: readonly ConnectorGrant[];
  missing: readonly ConnectorGrant[];
  blocked: ReadonlySet<string>;
  toolTitle: (tool: string) => string;
}) {
  return (
    <details className={styles.section} open={missing.length > 0}>
      <summary>
        <h2>{missing.length ? "Permission changes" : "Service permissions"}</h2>
        <Coverage grants={grants} />
        <Icon name="chevron-down" size={14} />
      </summary>
      <ul className={styles.rows}>
        {[...missing, ...grants.filter(({ granted }) => granted)].map(
          ({ label, level, granted, purpose, tools }) => {
            const shown = (
              granted ? tools.filter((tool) => !blocked.has(tool)) : tools
            ).map(toolTitle);
            return (
              <li key={label} data-missing={!granted}>
                <div className={styles.rowLine}>
                  <strong>{label}</strong>
                  {level && <span className={styles.level}>{level}</span>}
                  <span className={styles.rowEnd}>
                    {granted ? (
                      <span className={styles.granted}>
                        <Badge>Granted</Badge>
                      </span>
                    ) : (
                      <StateBadge tone="danger">Missing</StateBadge>
                    )}
                  </span>
                </div>
                {(shown.length > 0 || purpose) && (
                  <div className={styles.rowNote}>
                    <b>{granted ? "Available" : "Unlocks"}</b>{" "}
                    {purpose ?? <ToolNames tools={shown} />}
                  </div>
                )}
              </li>
            );
          },
        )}
      </ul>
    </details>
  );
}

function RecentCalls({
  calls,
  missing,
  toolTitle,
}: {
  calls: Awaited<ReturnType<typeof listCalls>>;
  missing: readonly ConnectorGrant[];
  toolTitle: (tool: string) => string;
}) {
  return (
    <TitledCard
      title="Recent calls"
      flush
      actions={
        calls.length === LATEST && (
          <span className="ls-help">Latest {LATEST}</span>
        )
      }
    >
      {calls.length === 0 ? (
        <p className={styles.empty}>No calls recorded yet.</p>
      ) : (
        <ol className={styles.rows}>
          {calls.map((call) => {
            const { agent, agentReturnsTo, machine, errorCode, errorMessage } =
              call;
            const grant =
              (errorCode === "missing_key" || errorCode === "unauthorized") &&
              missing.find(
                ({ label, tools }) =>
                  tools.includes(call.tool) &&
                  errorMessage?.toLowerCase().includes(label.toLowerCase()),
              );
            const status = !errorCode
              ? "Succeeded"
              : errorCode === "unfinished"
                ? "In progress or interrupted"
                : errorCode === "home_box_offline"
                  ? "Home Connection offline"
                  : grant
                    ? `${grant.label} grant missing`
                    : "Failed";
            return (
              <li key={call.id} className={styles.call} data-list-row>
                <div className={styles.rowLine}>
                  <strong data-list-title>
                    <TextLink href={`/activity/${call.id}`}>
                      {toolTitle(call.tool)}
                    </TextLink>
                  </strong>
                  <time
                    className={styles.rowEnd}
                    dateTime={call.createdAt.toISOString()}
                  >
                    {agoAfter(call.createdAt)}
                  </time>
                </div>
                <div
                  className={`${styles.rowNote} ${styles.callResult}`}
                  data-error={!!errorCode && errorCode !== "unfinished"}
                >
                  {agent ? (
                    <span className={styles.caller}>
                      <AgentMark
                        model={call.model}
                        name={agent}
                        picture={call.agentPicture}
                        address={agentReturnsTo}
                        decorative={!call.model}
                      />
                      <Name text={agent} />
                      {agentReturnsTo && (
                        <AgentPlace text={agentReturnsTo} isAfterName />
                      )}
                    </span>
                  ) : (
                    machine && <Name text={machine} />
                  )}
                  <span>{status}</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </TitledCard>
  );
}

function AgentAccess({
  usage,
  blocked,
  toolTitle,
}: {
  usage: Usage;
  blocked: ReadonlySet<string>;
  toolTitle: (tool: string) => string;
}) {
  const agents = usage.agents.map((agent) => ({
    ...agent,
    tools: usage.blockedFor(agent, blocked).map(toolTitle),
  }));
  const affected = agents.filter(({ tools }) => tools.length > 0);
  const unaffected = agents.filter(({ tools }) => tools.length === 0);
  return (
    <details className={styles.section} open={blocked.size > 0}>
      <summary>
        <h2>Agent access summary</h2>
        <span>{count(agents.length, "agent")}</span>
        <Icon name="chevron-down" size={14} />
      </summary>
      {agents.length === 0 ? (
        <p className="ls-help">No agents may use this connector.</p>
      ) : (
        <div className={styles.agentGroups}>
          {blocked.size > 0 && (
            <Agents
              title="Blocked by missing grants"
              agents={affected}
              empty="No agents are blocked."
            />
          )}
          <Agents
            title={blocked.size ? "Unaffected" : undefined}
            agents={unaffected}
            empty="No unaffected agents."
          />
        </div>
      )}
    </details>
  );
}

function Agents({
  title,
  agents,
  empty,
}: {
  title: string | undefined;
  agents: readonly (ConnectorAgent & { tools: readonly string[] })[];
  empty: string;
}) {
  return (
    <div>
      {title && <h3>{title}</h3>}
      {agents.length === 0 ? (
        <p>{empty}</p>
      ) : (
        <ul className={styles.agents}>
          {agents.map(({ id, name, picture, returnsTo, tools }) => (
            <li key={id} data-list-row data-blocked={tools.length > 0}>
              <AgentMark
                name={name}
                picture={picture}
                address={returnsTo}
                decorative
              />
              <div className={styles.agentInfo} data-list-title>
                <TextLink href={`/agents/${id}`}>
                  <Name text={name} />
                </TextLink>
                <AgentPlace text={returnsTo} isAfterName />
                {tools.length > 0 && (
                  <div>
                    <ToolNames tools={tools} />
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
