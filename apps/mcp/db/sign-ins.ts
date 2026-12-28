import type { RootBy } from "@agent-tools/internal";
import { and, eq, inArray, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type { Transaction } from "./agents";
import { db } from "./client";
import { hashOf } from "./hash";
import { agents } from "./schema/agents";
import { agentSignIns } from "./schema/sign-ins";

/**
 * The one file that reads and writes `agent_sign_ins`. What a sign-in does for
 * its agent is in `db/agents.ts`: who it lets in, and when it goes.
 */

/**
 * What an agent's CLI said when it asked. All of it is a claim, and the owner
 * saw it before they allowed it.
 */
export interface AskedSignIn {
  tokenHash: string;
  name: string;
  machineName: string;
  system: string;
  runsAs: string;
  inContainer: boolean;
  /** Null when it found no way. */
  rootBy: RootBy | null;
  /** Of the sign-ins that it could read there. Each only counts when it's one of this owner's that works. */
  readsTokenHashes: readonly string[];
  /** When the hosted app heard this. Not the agent's clock. */
  checkedAt: Date;
}

/** A fingerprint of this owner's machine sign-ins, for page invalidation. */
export function signInVersions(userId: string) {
  return sql`(select bit_xor(hashtextextended(ctid::text || ':' || xmin::text, 0))
    from ${agentSignIns} where user_id = ${userId})`;
}

/** How `agents.returns_to` begins for these. */
const CLI_PLACE = "the CLI on ";

/**
 * What a sign-in is called that was the owner's own, and its agent with it:
 * every call without a name, on a machine where no sign-in counts as the owner
 * any more. No agent can ask for this name: `agentNameSchema` refuses it.
 */
export const UNNAMED = "Unnamed";

/** What `agents.returns_to` holds for that one. Nobody looked at who it runs as: it's whatever uses the machine's own sign-in. */
export const unnamedPlaceOf = (machineName: string) =>
  `${CLI_PLACE}${machineName}`;

/**
 * What `agents.returns_to` holds for these: what the agent says about where it
 * runs. Nobody vouches for it, unlike the address of an agent of Clerk's.
 */
export const placeOf = ({
  machineName,
  runsAs,
}: Pick<AskedSignIn, "machineName" | "runsAs">) =>
  `${CLI_PLACE}${machineName}, as ${runsAs}`;

/** Whether what a page shows for an agent is such a place, and no address that an approval went to. */
export const isCliPlace = (returnsTo: string) =>
  returnsTo.startsWith(CLI_PLACE);

type Named = Pick<AskedSignIn, "machineName" | "name">;

/** Only among those that an agent asked for. One that was the owner's has no name to take. */
const named = (userId: string, { machineName, name }: Named) =>
  and(
    eq(agentSignIns.userId, userId),
    eq(agentSignIns.machineName, machineName),
    eq(agentSignIns.name, name),
    isNull(agentSignIns.fromMachineId),
  );

/** The agent that has this name on this machine, for the page where the owner allows one that asks. Undefined when there's none. */
export async function findNamed(userId: string, which: Named) {
  const [there] = await db()
    .select({
      agentId: agentSignIns.agentId,
      since: agentSignIns.createdAt,
      isIn: sql<boolean>`${and(isNotNull(agents.allowedAt), isNull(agents.disconnectedAt))}`,
    })
    .from(agentSignIns)
    .innerJoin(agents, eq(agents.id, agentSignIns.agentId))
    .where(named(userId, which));
  return there;
}

/**
 * The same inside an Allow, which nobody else can do for this name until the
 * transaction ends. So two at once can't both be the first with a name.
 */
export async function holdNamed(
  transaction: Transaction,
  userId: string,
  which: Named,
): Promise<string | undefined> {
  const lock = JSON.stringify([
    "sign-in",
    userId,
    which.machineName,
    which.name,
  ]);
  await transaction.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`,
  );
  const [there] = await transaction
    .select({ agentId: agentSignIns.agentId })
    .from(agentSignIns)
    .where(named(userId, which))
    .for("update");
  return there?.agentId;
}

/**
 * Every sign-in of an owner's agents, without its token. For the machines'
 * pages, which show them by the machine that each says it's on. Whether its
 * agent is still in is for `db/agents.ts` to say.
 */
export function listSignIns(userId: string) {
  return db()
    .select({
      agentId: agentSignIns.agentId,
      machineName: agentSignIns.machineName,
      system: agentSignIns.system,
      runsAs: agentSignIns.runsAs,
      inContainer: agentSignIns.inContainer,
      rootBy: agentSignIns.rootBy,
      readMachineIds: agentSignIns.readMachineIds,
      checkedAt: agentSignIns.checkedAt,
      fromMachineId: agentSignIns.fromMachineId,
      createdAt: agentSignIns.createdAt,
    })
    .from(agentSignIns)
    .where(eq(agentSignIns.userId, userId))
    .orderBy(agentSignIns.createdAt);
}

/** A new sign-in. Only `allowSignIn` and `countAsUnnamed` in `db/agents.ts` make one. */
export async function saveSignIn(
  transaction: Transaction,
  signIn: typeof agentSignIns.$inferInsert,
): Promise<void> {
  await transaction.insert(agentSignIns).values(signIn);
}

/** Deletes an agent's sign-in, so that its token never works again. Nothing happens for an agent that has none. */
export async function forgetSignIn(
  transaction: Transaction,
  agentId: string,
): Promise<void> {
  await transaction
    .delete(agentSignIns)
    .where(eq(agentSignIns.agentId, agentId));
}

/**
 * Whether a token is the sign-in of another agent than the one that asks with
 * it: one with another name, or on another machine. A sign-in is never given
 * another agent, so such a request could never be allowed.
 */
export async function isAnothers(
  tokenHash: string,
  { machineName, name }: Named,
): Promise<boolean> {
  const found = await db().$count(
    agentSignIns,
    and(
      eq(agentSignIns.tokenHash, tokenHash),
      or(
        ne(agentSignIns.machineName, machineName),
        ne(agentSignIns.name, name),
      ),
    ),
  );
  return found > 0;
}

/**
 * Which of the two a sign-in is. A token is only ever looked up as one of
 * them, by how it begins: an agent's own, which its CLI made when it asked, or
 * one that was the owner's, with the token of a machine.
 */
export type Was = "agents" | "owners";

const was = (which: Was) =>
  which === "owners"
    ? isNotNull(agentSignIns.fromMachineId)
    : isNull(agentSignIns.fromMachineId);

/** Whether a token is such a sign-in by now. Not a call: nothing is marked as seen. */
export async function isSignIn(token: string, which: Was): Promise<boolean> {
  const found = await db().$count(
    agentSignIns,
    and(eq(agentSignIns.tokenHash, hashOf(token)), was(which)),
  );
  return found > 0;
}

/**
 * Deletes what an agent asked for with the hash of a machine's own token. No
 * token of an agent's begins like that, so such a row never let anyone in. It
 * would only stand in the way when the owner makes that machine "Unnamed".
 */
export async function forgetAskedWith(
  transaction: Transaction,
  tokenHashes: readonly string[],
): Promise<void> {
  if (tokenHashes.length === 0) return;
  await transaction
    .delete(agentSignIns)
    .where(
      and(
        inArray(agentSignIns.tokenHash, [...tokenHashes]),
        isNull(agentSignIns.fromMachineId),
      ),
    );
}

const unnamedOn = (userId: string, machineName: string) =>
  and(
    eq(agentSignIns.userId, userId),
    eq(agentSignIns.machineName, machineName),
    isNotNull(agentSignIns.fromMachineId),
    isNull(agents.disconnectedAt),
  );

/**
 * The agent "Unnamed" of a machine of this name: the one that the owner's own
 * sign-ins there count as, once they said so. Undefined when there's none. For
 * the pages where one more is about to count as it.
 */
export async function findUnnamedOn(
  database: Pick<Transaction, "select">,
  userId: string,
  machineName: string,
): Promise<string | undefined> {
  const [there] = await database
    .select({ agentId: agentSignIns.agentId })
    .from(agentSignIns)
    .innerJoin(agents, eq(agents.id, agentSignIns.agentId))
    .where(unnamedOn(userId, machineName))
    .orderBy(agentSignIns.createdAt, agentSignIns.id)
    .limit(1);
  return there?.agentId;
}

/**
 * The same inside the step that makes a sign-in count as it. Nobody else can
 * do that for this machine until the transaction ends, so there's only ever
 * one "Unnamed" on a machine.
 */
export async function holdUnnamedOn(
  transaction: Transaction,
  userId: string,
  machineName: string,
): Promise<string | undefined> {
  const lock = JSON.stringify(["unnamed", userId, machineName]);
  await transaction.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${lock}, 0))`,
  );
  return findUnnamedOn(transaction, userId, machineName);
}

/**
 * The sign-ins among these hashes that count as "Unnamed" for this owner, by
 * the sign-in of theirs that each was. For what an agent says it can read: one
 * that reads such a sign-in can do what Unnamed may, and no more.
 */
export async function findUnnamedWith(
  database: Pick<Transaction, "select">,
  userId: string,
  tokenHashes: readonly string[],
): Promise<string[]> {
  if (tokenHashes.length === 0) return [];
  const found = await database
    .select({ machineId: agentSignIns.fromMachineId })
    .from(agentSignIns)
    .innerJoin(agents, eq(agents.id, agentSignIns.agentId))
    .where(
      and(
        eq(agentSignIns.userId, userId),
        inArray(agentSignIns.tokenHash, [...tokenHashes]),
        isNotNull(agentSignIns.fromMachineId),
        isNull(agents.disconnectedAt),
      ),
    );
  return found.flatMap(({ machineId }) => (machineId ? [machineId] : []));
}

/**
 * Deletes one sign-in that counts as "Unnamed", so that its token never works
 * again, for anybody. The others on that machine stay. Returns the agent that
 * it was, and whether that one has another sign-in left. Undefined when it
 * isn't such a sign-in of this owner's.
 */
export async function forgetUnnamed(
  transaction: Transaction,
  userId: string,
  machineId: string,
): Promise<{ agentId: string; hasMore: boolean } | undefined> {
  const [signIn] = await transaction
    .select({
      agentId: agentSignIns.agentId,
      machineName: agentSignIns.machineName,
    })
    .from(agentSignIns)
    .where(
      and(
        eq(agentSignIns.userId, userId),
        eq(agentSignIns.fromMachineId, machineId),
      ),
    );
  if (!signIn) return undefined;
  // So no other joins this Unnamed between here and its end.
  await holdUnnamedOn(transaction, userId, signIn.machineName);
  await transaction
    .delete(agentSignIns)
    .where(eq(agentSignIns.fromMachineId, machineId));
  const left = await transaction.$count(
    agentSignIns,
    eq(agentSignIns.agentId, signIn.agentId),
  );
  return { agentId: signIn.agentId, hasMore: left > 0 };
}

/** The agent that a sign-in of the owner's counts as by now, for the page that shows what became of a machine's request. */
export async function findUnnamedOf(
  machineId: string,
): Promise<string | undefined> {
  const [signIn] = await db()
    .select({ agentId: agentSignIns.agentId })
    .from(agentSignIns)
    .where(eq(agentSignIns.fromMachineId, machineId));
  return signIn?.agentId;
}

/** The sign-in that a token is, whatever became of its agent. Only as the kind that the token says it is. */
export async function findSignIn(token: string, which: Was) {
  const [signIn] = await db()
    .select()
    .from(agentSignIns)
    .where(and(eq(agentSignIns.tokenHash, hashOf(token)), was(which)));
  return signIn;
}

/** One sign-in of this agent, if it signed in with the CLI. Undefined for an agent of Clerk's. */
export async function findSignInOf(userId: string, agentId: string) {
  const [signIn] = await db()
    .select()
    .from(agentSignIns)
    .where(
      and(eq(agentSignIns.userId, userId), eq(agentSignIns.agentId, agentId)),
    );
  return signIn;
}

/**
 * Deletes the sign-in of a token whose agent is disconnected. The version
 * before this one disconnects an agent and leaves its sign-in, and could let
 * the agent back in with it later.
 */
export async function forgetIfOut(token: string): Promise<void> {
  const isOut = db()
    .select({ id: agents.id })
    .from(agents)
    .where(isNotNull(agents.disconnectedAt));
  await db()
    .delete(agentSignIns)
    .where(
      and(
        eq(agentSignIns.tokenHash, hashOf(token)),
        inArray(agentSignIns.agentId, isOut),
      ),
    );
}
