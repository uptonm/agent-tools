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

/** How `agents.returns_to` begins for these. */
const CLI_PLACE = "the CLI on ";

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

const named = (userId: string, { machineName, name }: Named) =>
  and(
    eq(agentSignIns.userId, userId),
    eq(agentSignIns.machineName, machineName),
    eq(agentSignIns.name, name),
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
    })
    .from(agentSignIns)
    .where(eq(agentSignIns.userId, userId))
    .orderBy(agentSignIns.createdAt);
}

/** A new agent's sign-in. Only `allowSignIn` in `db/agents.ts` makes one. */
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

/** Whether a token is an agent's sign-in by now. Not a call: nothing is marked as seen. */
export async function isSignIn(token: string): Promise<boolean> {
  const found = await db().$count(
    agentSignIns,
    eq(agentSignIns.tokenHash, hashOf(token)),
  );
  return found > 0;
}

/** The sign-in that a token is, whatever became of its agent. */
export async function findSignIn(token: string) {
  const [signIn] = await db()
    .select()
    .from(agentSignIns)
    .where(eq(agentSignIns.tokenHash, hashOf(token)));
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
