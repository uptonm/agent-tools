import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { type PartId, partsOf } from "@agent-tools/internal";
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  not,
  or,
  sql,
  TransactionRollbackError,
} from "drizzle-orm";
import { apiNamed } from "../access/api-catalog";
import { apiServiceOf } from "../access/machine-tools";
import { mayCall } from "../access/may-call";
import {
  type Level,
  levelOfPart,
  levelWithoutParts,
  lowerTo,
  lowest,
} from "../access/older-levels";
import {
  type Change,
  type Columns,
  change,
  NOTHING,
  OFF,
  type Permissions,
} from "../access/permissions";
import type { ToolList } from "../access/tool-list";
import type { AgentCaller } from "../auth/caller";
import type { AgentIdentity } from "../auth/clerk";
import { toolboxes } from "../toolboxes";
import { recordAgentAccess } from "./agent-access";
import { apiPermissionsOf, savedApiGroups } from "./api-permissions";
import { cancelRequests, recoverWorkerApprovals } from "./approvals";
import { db } from "./client";
import {
  type AskedMachine,
  addMachine,
  findWorking,
  signOutToCount,
} from "./machines";
import { ASK_TOOL, cancelMessages } from "./messages";
import { activity } from "./schema/activity";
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
import { approvals } from "./schema/approvals";
import { forgetSeparateOn } from "./separate";
import {
  type AskedSignIn,
  findSignIn,
  findSignInOf,
  findUnnamedWith,
  forgetAskedWith,
  forgetIfOut,
  forgetSignIn,
  forgetUnnamed,
  holdNamed,
  holdUnnamedOn,
  placeOf,
  saveSignIn,
  UNNAMED,
  unnamedPlaceOf,
  type Was,
} from "./sign-ins";
import { cancelSuggestions, type OneRequest } from "./suggestions";

/** For each user. Only one that was approved at Clerk gets this far, so they're rarely more than one. */
const MOST_WAITING = 20;

const one = (userId: string, agentId: string) =>
  and(eq(agents.id, agentId), eq(agents.userId, userId));

const connected = (userId: string, agentId: string) =>
  and(one(userId, agentId), isNull(agents.disconnectedAt));

const allowed = (userId: string, agentId: string) =>
  and(connected(userId, agentId), isNotNull(agents.allowedAt));

/**
 * How `client_id` begins for an agent that signed in with the CLI on a machine.
 * Clerk knows none of these. It isn't an address and Clerk makes up its own
 * IDs, so no client of Clerk's has one, and `auth/caller.ts` refuses a token
 * that says so anyway.
 */
const CLI_CLIENT = "cli/";

export const isCliClient = (clientId: string) =>
  clientId.startsWith(CLI_CLIENT);

const isFromCli = sql<boolean>`starts_with(${agents.clientId}, ${CLI_CLIENT})`;

export type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

/**
 * An older version may have served since these were saved, during a deploy or
 * after a rollback. Where it saved another level, the lowest counts. One that
 * was changed there and changed back looks untouched, and an agent that was let
 * in there may do nothing here.
 */
async function readPermissions(
  database: Pick<Transaction, "select">,
  agentIds: string[],
): Promise<ReadonlyMap<string, Permissions>> {
  const [columns, tools] = await Promise.all([
    database
      .select({
        saved: agentColumns,
        level: agentPartLevels.level,
        savedServiceLevel: agentPartLevels.serviceLevel,
        serviceLevel: agentLevels.level,
      })
      .from(agentColumns)
      .leftJoin(
        agentPartLevels,
        and(
          eq(agentPartLevels.agentId, agentColumns.agentId),
          eq(agentPartLevels.part, agentColumns.part),
        ),
      )
      .leftJoin(
        agentLevels,
        and(
          eq(agentLevels.agentId, agentColumns.agentId),
          eq(
            agentLevels.service,
            sql`split_part(${agentColumns.part}, '/', 1)`,
          ),
        ),
      )
      .where(inArray(agentColumns.agentId, agentIds)),
    database
      .select()
      .from(agentTools)
      .where(inArray(agentTools.agentId, agentIds)),
  ]);
  /** The most that an older version left, or everything when it changed nothing. */
  const leftBy = (saved: Level | null, now: Level | null): Level =>
    saved !== null && saved === now ? "allow" : (now ?? "off");
  return new Map(
    agentIds.map((id) => {
      const own = columns.filter(({ saved }) => saved.agentId === id);
      const levels = own.map((row): [PartId, Level] => [
        row.saved.part,
        lowest(
          leftBy(row.saved.level, row.level),
          leftBy(row.savedServiceLevel, row.serviceLevel),
        ),
      ]);
      const saved: Permissions = {
        ...apiPermissionsOf(tools.filter(({ agentId }) => agentId === id)),
        columns: new Map(
          own.map(({ saved: { part, reads, writes } }): [PartId, Columns] => [
            part,
            { reads, writes },
          ]),
        ),
      };
      return [id, lowerTo(new Map(levels), saved)];
    }),
  );
}

/**
 * As it was at one moment. The owner can replace all of it between the two
 * looks, and then an agent would have the old columns with the new tools. From
 * "Writes Allow, but this tool Off" to "Writes Off", that tool would run.
 */
const readPermissionsNow = (agentIds: string[]) =>
  db().transaction((transaction) => readPermissions(transaction, agentIds), {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });

/**
 * Saves all that an agent may do, and ends what it asked for and may no longer
 * do. Returns its messages that ended with it, for `withdrawEmpty`.
 */
export async function replacePermissions(
  transaction: Transaction,
  agentId: string,
  permissions: Permissions,
): Promise<OneRequest[]> {
  const access = { kind: "agent", isWaiting: false, permissions } as const;
  const refused = toolboxes.flatMap((toolbox) =>
    toolbox.tools
      .filter((tool) => mayCall(access, toolbox, tool) === "refuse")
      .map(({ name }) => name),
  );
  const parts = toolboxes.flatMap((toolbox) =>
    partsOf(toolbox).map((part) => ({
      agentId,
      part: part.id,
      ...(permissions.columns.get(part.id) ?? OFF),
      level: levelOfPart(part, permissions),
      serviceLevel: levelWithoutParts(toolbox, permissions),
    })),
  );
  const services = toolboxes.map((toolbox) => ({
    agentId,
    service: toolbox.service,
    level: levelWithoutParts(toolbox, permissions),
  }));
  const tools = [
    ...[...permissions.tools].map(([tool, setting]) => ({
      tool,
      setting,
      since: permissions.toolVersions?.get(tool),
    })),
    ...savedApiGroups(permissions),
  ].map((row) => ({ agentId, ...row }));
  const waiting = await transaction
    .selectDistinct({ name: approvals.tool })
    .from(approvals)
    .where(
      and(eq(approvals.agentId, agentId), eq(approvals.status, "waiting")),
    );
  for (const { name } of waiting) {
    if (!apiServiceOf(name)) continue;
    const api = await apiNamed(toolboxes, name);
    const tool = api?.byName.get(name);
    if (!api || !tool || mayCall(access, api.toolbox, tool) === "refuse")
      refused.push(name);
  }
  await cancelRequests(transaction, agentId, refused);
  const ended = refused.includes(ASK_TOOL)
    ? await cancelMessages(transaction, agentId)
    : [];
  for (const table of [
    agentColumns,
    agentTools,
    agentPartLevels,
    agentLevels,
  ]) {
    await transaction.delete(table).where(eq(table.agentId, agentId));
  }
  await transaction.insert(agentColumns).values(parts);
  if (tools.length > 0) await transaction.insert(agentTools).values(tools);
  await transaction.insert(agentPartLevels).values(parts);
  await transaction.insert(agentLevels).values(services);
  return ended;
}

/**
 * What an agent may do now, or undefined once it's disconnected. Until the
 * transaction ends, nobody can change that.
 */
export async function holdPermissions(
  transaction: Transaction,
  userId: string,
  agentId: string,
): Promise<Permissions | undefined> {
  const [agent] = await transaction
    .select({ id: agents.id })
    .from(agents)
    .where(allowed(userId, agentId))
    .for("no key update");
  return agent && (await readPermissions(transaction, [agentId])).get(agentId);
}

/** The agent as it is now, or undefined once it's disconnected. */
export async function findAgent(
  userId: string,
  agentId: string,
): Promise<AgentCaller | undefined> {
  const found = await findAgentWithName(userId, agentId);
  if (!found) return undefined;
  const { name: _name, returnsTo: _returnsTo, ...caller } = found;
  return caller;
}

/** Also includes the name it put on its Agents page. */
export async function findAgentWithName(
  userId: string,
  agentId: string,
): Promise<(AgentCaller & { name: string; returnsTo: string }) | undefined> {
  const [found] = await db()
    .select({
      agent: agents,
      pausedSince: pauses.since,
      signInsPausedSince: signInPauses.since,
    })
    .from(agents)
    .leftJoin(pauses, eq(pauses.userId, agents.userId))
    .leftJoin(signInPauses, eq(signInPauses.userId, agents.userId))
    .where(connected(userId, agentId));
  if (!found) return undefined;
  const { agent, pausedSince, signInsPausedSince } = found;
  const isWaiting = agent.allowedAt === null;
  const permissions = isWaiting
    ? undefined
    : (await readPermissionsNow([agentId])).get(agentId);
  return {
    kind: "agent",
    userId,
    agentId,
    isWaiting,
    isPaused:
      pausedSince !== null ||
      signInsPausedSince !== null ||
      agent.pausedAt !== null,
    ...(agent.pausedAt !== null && { isIndividuallyPaused: true }),
    ...(pausedSince !== null && { isGloballyPaused: true }),
    ...(signInsPausedSince !== null && { isSignInPaused: true }),
    permissions: permissions ?? NOTHING,
    toolList: agent.toolList,
    name: agent.name,
    returnsTo: agent.returnsTo,
  };
}

/**
 * The same, with its machine when the database has a CLI sign-in for it.
 * Nothing that a request claims goes in: only what was saved when it signed in.
 */
export async function findAgentToCarryOut(
  userId: string,
  agentId: string,
): Promise<AgentCaller | undefined> {
  const caller = await findAgent(userId, agentId);
  if (!caller) return undefined;
  const signIn = await findSignInOf(userId, agentId);
  if (!signIn) return caller;
  const { machineName: name, runsAs, name: agentName } = signIn;
  return {
    ...caller,
    machine: {
      name,
      runsAs,
      agentName,
      isUnnamed: signIn.fromMachineId !== null,
    },
  };
}

/**
 * The same by its own ID, for one that signed in with the CLI: marks it as
 * seen, and says what it may do now. Undefined once it's disconnected, and for
 * any agent that didn't sign in that way.
 */
async function seeAgentHere(
  userId: string,
  agentId: string,
): Promise<AgentCaller | undefined> {
  const [agent] = await db()
    .update(agents)
    .set({ lastSeenAt: new Date() })
    .where(and(connected(userId, agentId), isFromCli))
    .returning({ id: agents.id });
  return agent && findAgent(userId, agentId);
}

/** Marks the agent as seen, and says what it may do now. Undefined when it was never here. */
export async function seeAgent(
  userId: string,
  clientId: string,
): Promise<AgentCaller | "disconnected" | undefined> {
  const [agent] = await db()
    .update(agents)
    .set({ lastSeenAt: new Date() })
    .where(and(eq(agents.userId, userId), eq(agents.clientId, clientId)))
    .returning({ id: agents.id });
  return agent && ((await findAgent(userId, agent.id)) ?? "disconnected");
}

/**
 * So nobody can fill the page. What's saved about one that waits goes with it:
 * its refused calls and, if the version before this one let it in, more.
 */
async function dropOldestWaiting(
  transaction: Transaction,
  userId: string,
): Promise<void> {
  const tooMany = await transaction
    .select({ id: agents.id })
    .from(agents)
    .where(
      and(
        eq(agents.userId, userId),
        isNull(agents.allowedAt),
        isNull(agents.disconnectedAt),
      ),
    )
    .orderBy(desc(agents.approvedAt))
    .offset(MOST_WAITING)
    .for("update");
  const ids = tooMany.map(({ id }) => id);
  if (ids.length === 0) return;
  for (const table of [activity, approvals, agentLevels]) {
    await transaction.delete(table).where(inArray(table.agentId, ids));
  }
  await transaction.delete(agents).where(inArray(agents.id, ids));
}

/**
 * For an agent that the owner just approved at Clerk. It waits until they
 * allow it here. Changes nothing for one that was here before.
 */
export async function addAgent(
  userId: string,
  identity: AgentIdentity,
): Promise<void> {
  await db().transaction(async (transaction) => {
    const added = await transaction
      .insert(agents)
      .values({ userId, ...identity })
      .onConflictDoNothing()
      .returning({ id: agents.id });
    if (added.length > 0) await dropOldestWaiting(transaction, userId);
  });
}

/**
 * Lets in an agent that waits, or that was disconnected, with these permissions
 * and none from before. Changes nothing for one that's in, so a second press doesn't either.
 * Returns its messages that ended with it, for `withdrawEmpty`.
 */
export async function allowAgent(
  userId: string,
  agentId: string,
  permissions: Permissions,
): Promise<OneRequest[]> {
  return db().transaction(async (transaction) => {
    const [agent] = await transaction
      .update(agents)
      .set({ allowedAt: new Date(), disconnectedAt: null, pausedAt: null })
      .where(
        and(
          one(userId, agentId),
          or(isNull(agents.allowedAt), isNotNull(agents.disconnectedAt)),
          // One that signed in with the CLI comes back by asking again, with a
          // new sign-in. Its old token may be anybody's by now.
          not(isFromCli),
        ),
      )
      .returning({ id: agents.id });
    if (!agent) return [];
    // A version from before messages leaves them when it disconnects an agent.
    const ended = await cancelMessages(transaction, agentId);
    await replacePermissions(transaction, agentId, permissions);
    await recordAgentAccess(transaction, { userId, agentId, kind: "allowed" });
    return ended;
  });
}

/**
 * Lets in an agent that asked with the CLI on a machine, at the owner's Allow.
 * There's no row before that, so such an agent never waits here. Returns its ID.
 */
async function letInFromCli(
  transaction: Transaction,
  userId: string,
  identity: Pick<AgentIdentity, "name" | "returnsTo">,
  permissions: Permissions,
): Promise<string> {
  const id = randomUUID();
  await transaction.insert(agents).values({
    id,
    userId,
    clientId: `${CLI_CLIENT}${id}`,
    ...identity,
    allowedAt: new Date(),
  });
  await replacePermissions(transaction, id, permissions);
  await recordAgentAccess(transaction, {
    userId,
    agentId: id,
    kind: "allowed",
  });
  return id;
}

/**
 * The owner's Allow for an agent on a machine, with what they picked. Nothing
 * but this makes a sign-in, and it always makes a new agent.
 *
 * `replaces` is the agent that the owner saw under this name on this machine,
 * or null when they saw none. "changed" when that isn't what's there now: then
 * nothing happens, and they look again. Otherwise the one that's there is
 * disconnected like any agent, and its sign-in is deleted. So the old token
 * leads to nothing, and what the old one asked for, was answered and did stays
 * with the old one. `emptied` is for `withdrawEmpty`.
 */
export async function allowSignIn(
  transaction: Transaction,
  userId: string,
  asked: AskedSignIn,
  replaces: string | null,
  permissions: Permissions,
): Promise<{ agentId: string; emptied: OneRequest[] } | "changed"> {
  const { readsTokenHashes, ...claims } = asked;
  const there = await holdNamed(transaction, userId, asked);
  if ((there ?? null) !== replaces) return "changed";
  // Also when the version before this one disconnected it already, and left its sign-in.
  const emptied = there ? await disconnectIn(transaction, userId, there) : [];
  // Only a sign-in of this owner's that still works, as theirs or as Unnamed. Anything else that it names is nobody's.
  const reads = await findWorking(transaction, userId, readsTokenHashes);
  const readsUnnamed = await findUnnamedWith(
    transaction,
    userId,
    readsTokenHashes,
  );
  const agentId = await letInFromCli(
    transaction,
    userId,
    { name: asked.name, returnsTo: placeOf(asked) },
    permissions,
  );
  await saveSignIn(transaction, {
    agentId,
    userId,
    ...claims,
    readMachineIds: [...reads.map(({ id }) => id), ...readsUnnamed],
  });
  // The owner's word "separate" was about the agents that were there. In this step, so it never outlasts a new one.
  await forgetSeparateOn(transaction, userId, asked.machineName);
  return { agentId, emptied };
}

/**
 * The sign-ins that were the owner's own on a machine, saved as the sign-ins
 * of that machine's "Unnamed". Each keeps its token, so whatever uses it there
 * goes on, as an agent with what the owner picked. `joins` is the Unnamed that
 * is there already: then its permissions stay as they are. Returns its ID.
 */
async function saveAsUnnamed(
  transaction: Transaction,
  userId: string,
  machineName: string,
  were: readonly (AskedMachine & { id: string })[],
  joins: string | undefined,
  permissions: Permissions,
): Promise<string> {
  const agentId =
    joins ??
    (await letInFromCli(
      transaction,
      userId,
      { name: UNNAMED, returnsTo: unnamedPlaceOf(machineName) },
      permissions,
    ));
  // What an agent may have asked for with the hash of the owner's token never let anybody in.
  await forgetAskedWith(
    transaction,
    were.map(({ tokenHash }) => tokenHash),
  );
  for (const { id, system, tokenHash } of were) {
    await saveSignIn(transaction, {
      agentId,
      userId,
      tokenHash,
      name: UNNAMED,
      machineName,
      system,
      fromMachineId: id,
    });
  }
  return agentId;
}

/**
 * The owner's word that sign-ins of their own on a machine no longer count as
 * them, but as that machine's "Unnamed". In one step, each is signed out as a
 * machine's and saved as an agent's, with the same token. So there's no moment
 * when it's neither or both, and a version from before this one sees a machine
 * that's signed out.
 *
 * A sign-in only ever loses rights this way. Nothing here or anywhere else
 * makes one count as the owner again: for that, they sign in anew, which makes
 * a new token.
 *
 * `machineIds` are the sign-ins that the page listed, and `joins` the Unnamed
 * that it showed there, or null. "changed" when one of those isn't so any
 * more: then nothing happens, and they look again.
 */
export async function countAsUnnamed(
  userId: string,
  machineName: string,
  machineIds: readonly string[],
  joins: string | null,
  permissions: Permissions,
): Promise<{ agentId: string } | "changed"> {
  return db()
    .transaction(async (transaction) => {
      const there = await holdUnnamedOn(transaction, userId, machineName);
      if ((there ?? null) !== joins) return "changed" as const;
      const were = await signOutToCount(
        transaction,
        userId,
        machineName,
        machineIds,
      );
      // Takes back the ones that it did sign out.
      if (!were) return transaction.rollback();
      const agentId = await saveAsUnnamed(
        transaction,
        userId,
        machineName,
        were,
        there,
        permissions,
      );
      return { agentId };
    })
    .catch((error) => {
      if (error instanceof TransactionRollbackError) return "changed" as const;
      throw error;
    });
}

/**
 * A machine that the owner connected as "Unnamed": its sign-in never counts
 * as them. It joins the Unnamed that's on a machine of that name. If there's
 * none, it starts one that may do nothing, until the owner turns something on.
 *
 * `joins` is the Unnamed that the page showed there, or null. "changed" when
 * that isn't so any more, and then nothing is saved: what the new sign-in may
 * do is what the page said, or the owner looks again. An Unnamed is an agent
 * that gets in there, so the owner's word "Separate" ends with it.
 */
export async function connectAsUnnamed(
  transaction: Transaction,
  userId: string,
  asked: AskedMachine,
  joins: string | null,
): Promise<"changed" | undefined> {
  const there = await holdUnnamedOn(transaction, userId, asked.name);
  if ((there ?? null) !== joins) return "changed";
  await forgetSeparateOn(transaction, userId, asked.name);
  const id = await addMachine(transaction, userId, asked, "unnamed");
  await saveAsUnnamed(
    transaction,
    userId,
    asked.name,
    [{ ...asked, id }],
    there,
    NOTHING,
  );
  return undefined;
}

/**
 * The agent that a sign-in belongs to, as it is now, with its machine next to
 * it. Marks it as seen. Undefined for a token that nobody has, and once the
 * agent is disconnected: that's the one thing that ends it, as for every agent.
 *
 * `which` is the kind of sign-in that the token says it is, and it's looked up
 * as that alone: an agent's own, or one that was the owner's and counts as
 * "Unnamed". A sign-in is never given to another agent, so whatever happens
 * between the two steps here, a token only ever gets its own agent or nothing.
 */
export async function seeSignIn(
  token: string,
  which: Was,
): Promise<AgentCaller | undefined> {
  const signIn = await findSignIn(token, which);
  if (!signIn) return undefined;
  const agent = await seeAgentHere(signIn.userId, signIn.agentId);
  if (!agent) {
    await forgetIfOut(token);
    return undefined;
  }
  const { machineName: name, runsAs, name: agentName } = signIn;
  return {
    ...agent,
    machine: {
      name,
      runsAs,
      agentName,
      isUnnamed: signIn.fromMachineId !== null,
    },
  };
}

/** Changes what an agent that's in may do, one after the other. Returns its messages that ended with it. */
export async function editPermissions(
  userId: string,
  agentId: string,
  next: (permissions: Permissions) => Permissions,
): Promise<OneRequest[]> {
  return db().transaction(async (transaction) => {
    const now = await holdPermissions(transaction, userId, agentId);
    if (!now) return [];
    const updated = next(now);
    if (!isDeepStrictEqual(now, updated)) {
      await recordAgentAccess(transaction, {
        userId,
        agentId,
        kind: "permissions",
      });
    }
    return replacePermissions(transaction, agentId, updated);
  });
}

/** Leaves everything else as it is. */
export const changePermissions = (
  userId: string,
  agentId: string,
  ...changes: readonly Change[]
) => editPermissions(userId, agentId, (now) => change(now, ...changes));

/** Replaces all of it, whatever the owner chose before. */
export const resetPermissions = (
  userId: string,
  agentId: string,
  permissions: Permissions,
) => editPermissions(userId, agentId, () => permissions);

/** The Machines list needs identities, never the tool permissions of each agent. */
export function machineAgents(userId: string) {
  const { id, name, returnsTo, lastSeenAt } = agents;
  return db()
    .select({ id, name, returnsTo, lastSeenAt })
    .from(agents)
    .where(and(eq(agents.userId, userId), isNull(agents.disconnectedAt)));
}

/** The requested agents and what each may do, the last allowed first. */
export async function listAgents(
  userId: string,
  scope?: "connected" | { id: string },
) {
  const rows = await db()
    .select()
    .from(agents)
    .where(
      and(
        eq(agents.userId, userId),
        scope === "connected"
          ? and(isNotNull(agents.allowedAt), isNull(agents.disconnectedAt))
          : scope && eq(agents.id, scope.id),
      ),
    )
    .orderBy(desc(agents.allowedAt), desc(agents.approvedAt));
  const permissions = await readPermissionsNow(rows.map(({ id }) => id));
  return rows.map((agent) => ({
    ...agent,
    permissions: permissions.get(agent.id) ?? NOTHING,
  }));
}

/** The owner approved this agent, but its sign-in names another address, or none. */
export async function recordRefusal(
  userId: string,
  identity: AgentIdentity,
  issuedFor: string | null,
): Promise<void> {
  const refusal = { ...identity, issuedFor, lastTriedAt: new Date() };
  await db()
    .insert(refusedAgents)
    .values({ userId, ...refusal })
    .onConflictDoUpdate({
      target: [refusedAgents.userId, refusedAgents.clientId],
      set: refusal,
    });
}

export function listRefusals(userId: string) {
  return db()
    .select()
    .from(refusedAgents)
    .where(eq(refusedAgents.userId, userId))
    .orderBy(desc(refusedAgents.lastTriedAt));
}

export async function setToolList(
  userId: string,
  agentId: string,
  toolList: ToolList,
): Promise<void> {
  await db().update(agents).set({ toolList }).where(connected(userId, agentId));
}

/** Counts from this agent's next call. Its permissions and requests stay put. */
export async function setAgentPaused(
  userId: string,
  agentId: string,
  paused: boolean,
): Promise<void> {
  await db().transaction(async (transaction) => {
    const [changed] = await transaction
      .update(agents)
      .set({ pausedAt: paused ? new Date() : null })
      .where(
        and(
          allowed(userId, agentId),
          paused ? isNull(agents.pausedAt) : isNotNull(agents.pausedAt),
        ),
      )
      .returning({ id: agents.id });
    if (changed) {
      if (paused) await recoverWorkerApprovals(userId, agentId, transaction);
      await recordAgentAccess(transaction, {
        userId,
        agentId,
        kind: paused ? "paused" : "resumed",
      });
    }
  });
}

/**
 * Also keeps out one that still waits. Returns what only this agent asked the
 * owner about, for `withdrawEmpty`.
 *
 * The sign-in of one that came with the CLI is deleted with it, also when the
 * version before this one disconnected it and left that. So its token never
 * works again: nothing that lets an agent back in can bring it back.
 */
async function disconnectIn(
  transaction: Transaction,
  userId: string,
  agentId: string,
): Promise<OneRequest[]> {
  const [theirs] = await transaction
    .select({ id: agents.id, allowedAt: agents.allowedAt })
    .from(agents)
    .where(one(userId, agentId));
  if (!theirs) return [];
  await forgetSignIn(transaction, agentId);
  const disconnected = await transaction
    .update(agents)
    .set({ disconnectedAt: new Date() })
    .where(connected(userId, agentId))
    .returning({ id: agents.id });
  if (disconnected.length === 0) return [];
  await recordAgentAccess(transaction, {
    userId,
    agentId,
    kind: theirs.allowedAt ? "disconnected" : "declined",
  });
  await cancelRequests(transaction, agentId);
  return [
    ...(await cancelSuggestions(transaction, agentId)),
    ...(await cancelMessages(transaction, agentId)),
  ];
}

/**
 * Ends one sign-in that counts as "Unnamed", alone. When it was the last one
 * of its machine's Unnamed, that agent is disconnected with it, like any
 * agent. Returns what only that agent asked the owner about, for `withdrawEmpty`.
 */
export const signOutUnnamed = (
  userId: string,
  machineId: string,
): Promise<OneRequest[]> =>
  db().transaction(async (transaction) => {
    const ended = await forgetUnnamed(transaction, userId, machineId);
    if (!ended || ended.hasMore) return [];
    return disconnectIn(transaction, userId, ended.agentId);
  });

export const disconnectAgent = (
  userId: string,
  agentId: string,
): Promise<OneRequest[]> =>
  db().transaction((transaction) => disconnectIn(transaction, userId, agentId));
