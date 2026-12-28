import { type SQL, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { db } from "./client";
import { activity } from "./schema/activity";
import { agentProfiles } from "./schema/agent-profiles";
import {
  agentColumns,
  agentLevels,
  agentPartLevels,
  agents,
  agentTools,
  pauses,
  refusedAgents,
  signInPauses,
} from "./schema/agents";
import { approvalAnswers } from "./schema/approval-answers";
import {
  connectionPicks,
  connections,
  connectorFields,
  connectorKeys,
  githubPersonalTokens,
} from "./schema/connections";
import { decisions } from "./schema/decisions";
import { devices } from "./schema/devices";
import { homeBoxes, homeBoxSetups } from "./schema/home-box";
import {
  machineCordons,
  machineDrains,
  machines,
  queueMachines,
  queuePowerSignals,
} from "./schema/machines";
import { messagesToOwner } from "./schema/messages";
import { notificationSounds, notifications } from "./schema/notifications";
import { givenPresets, presets } from "./schema/presets";
import { runs } from "./schema/queue";
import { repoFolders, repoTexts } from "./schema/repo-texts";
import { agentSignIns, saidSeparate } from "./schema/sign-ins";
import { suggestions } from "./schema/suggestions";

const identities = [agents, machines, agentSignIns];
const settings = [
  connectorFields,
  connectorKeys,
  connections,
  connectionPicks,
  githubPersonalTokens,
];
const home = [homeBoxes, homeBoxSetups];
const access = [agentColumns, agentTools, agentPartLevels, agentLevels];
const byPage = {
  activity: [...identities, activity, approvalAnswers],
  agents: [
    ...identities,
    ...settings,
    refusedAgents,
    signInPauses,
    pauses,
    presets,
    givenPresets,
    saidSeparate,
  ],
  connectors: [
    ...identities,
    ...settings,
    ...home,
    activity,
    runs,
    repoFolders,
  ],
  machines: [
    ...identities,
    machineCordons,
    queueMachines,
    machineDrains,
    runs,
    saidSeparate,
  ],
  "home-connection": [...home, machines],
  specs: [...settings, repoFolders, repoTexts, suggestions, decisions],
  notifications: [
    ...identities,
    notifications,
    notificationSounds,
    devices,
    messagesToOwner,
    decisions,
  ],
  usage: [...settings, ...home],
} satisfies Record<string, PgTable[]>;

export type LivePageName = keyof typeof byPage;

export function isLivePageName(name: string | null): name is LivePageName {
  return name !== null && Object.hasOwn(byPage, name);
}

function rows(table: PgTable, where: SQL) {
  return sql`(select string_agg(item.ctid::text || ':' || item.xmin::text, ',' order by item.ctid)
    from ${table} as item where ${where})`;
}

/** Read the same owner-scoped change hint before rendering and when polling.
 * Row versions cover inserts, replacements and deletes without opening saved
 * values or relying on every writer to remember an invalidation call.
 */
export async function moduleVersion(userId: string, page: LivePageName) {
  const versions = byPage[page].map((table) =>
    rows(table, sql`item.user_id = ${userId}`),
  );
  if (
    ["activity", "agents", "connectors", "machines", "notifications"].includes(
      page,
    )
  ) {
    const ownerAgent = sql`item.agent_id in (select id from ${agents} where user_id = ${userId})`;
    versions.push(rows(agentProfiles, ownerAgent));
    if (page === "agents" || page === "connectors") {
      versions.push(...access.map((table) => rows(table, ownerAgent)));
    }
  }
  if (page === "machines") {
    versions.push(sql`(select string_agg(signal.ctid::text || ':' || signal.xmin::text
      || ':' || coalesce((signal.available_until <= now())::text, ''), ',' order by signal.ctid)
      from ${queuePowerSignals} as signal join ${queueMachines} as machine
        on signal.token_hash = machine.power_token_hash where machine.user_id = ${userId})`);
  }
  const [result] = (
    await db().execute<{ version: string }>(sql`
    select md5(json_build_array(${sql.join(versions, sql`, `)})::text) as version
  `)
  ).rows;
  if (!result) throw new Error("Missing page version");
  return result.version;
}
