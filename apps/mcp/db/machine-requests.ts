import { randomInt } from "node:crypto";
import type {
  AgentAnswer,
  MachineAnswer,
  NewAgent,
  NewMachine,
} from "@agent-tools/internal";
import {
  and,
  DrizzleQueryError,
  eq,
  gt,
  isNotNull,
  lt,
  sql,
  TransactionRollbackError,
} from "drizzle-orm";
import type { Permissions } from "../access/permissions";
import { inTwoHalves, LENGTH, LETTERS } from "../server/machine-code";
import { allowSignIn, connectAsUnnamed } from "./agents";
import { db } from "./client";
import { hashOf } from "./hash";
import { addMachine, findMachine, findWorking } from "./machines";
import {
  machineRequests,
  machines,
  wrongMachineCodes,
} from "./schema/machines";
import {
  findUnnamedOf,
  findUnnamedWith,
  isAnothers,
  isSignIn,
} from "./sign-ins";
import type { OneRequest } from "./suggestions";

export const MINUTES_TO_CONNECT = 10;
/** Longer, so the page can say that a code expired, and the machine that it was denied. */
const MINUTES_KEPT = 20;
/**
 * A new request pushes out the oldest ones above these. It's never refused, so
 * nobody can keep the owner out by asking a lot. They'd need a thousand
 * networks, all of them at once in the half minute that the owner needs.
 */
const MOST_FROM_ONE_NETWORK = 10;
const MOST_IN_ALL = 10_000;
const MOST_WRONG_CODES = 10;

const ago = (minutes: number) => sql`now() - ${`${minutes} minutes`}::interval`;

const newCode = () =>
  Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join(
    "",
  );

/** Drizzle's errors repeat the values of a query, and errors end up in the log. */
function withoutValues(error: unknown): never {
  throw error instanceof DrizzleQueryError
    ? new Error("The database refused a query.", { cause: error.cause })
    : error;
}

/** Deletes what is past its time, and what is too much. */
export async function tidyMachineRequests(network?: string): Promise<void> {
  const newestFirst = sql`order by created_at desc, id`;
  await db()
    .delete(machineRequests)
    .where(lt(machineRequests.createdAt, ago(MINUTES_KEPT)));
  await db()
    .delete(machineRequests)
    .where(
      sql`${machineRequests.id} in (select id from ${machineRequests} ${newestFirst} offset ${MOST_IN_ALL})`,
    );
  if (!network) return;
  await db()
    .delete(machineRequests)
    .where(
      sql`${machineRequests.id} in (select id from ${machineRequests} where network = ${network} ${newestFirst} offset ${MOST_FROM_ONE_NETWORK})`,
    );
}

/** Returns the code for the owner, or undefined for a token that has asked before. */
async function ask(
  asks: Omit<typeof machineRequests.$inferInsert, "code">,
): Promise<string | undefined> {
  const [request] = await db()
    .insert(machineRequests)
    .values({ code: inTwoHalves(newCode()), ...asks })
    .onConflictDoNothing()
    .returning({ code: machineRequests.code })
    .catch(withoutValues);
  await tidyMachineRequests(asks.network);
  return request?.code;
}

/** Saves that a machine asks to be connected. */
export const askForMachine = (
  { tokenHash, name, system }: NewMachine,
  network: string,
): Promise<string | undefined> => ask({ tokenHash, name, system, network });

/**
 * Saves that an agent on a machine asks to be let in. It's a request like a
 * machine's, with the same code and the same limits, and it makes no agent:
 * only the owner's Allow does.
 *
 * Undefined also for a token that's another agent's sign-in already. The CLI
 * makes a new token each time, so nothing honest asks like that, and the owner
 * never gets a request that they couldn't allow.
 */
export async function askForAgent(
  { machine, name, ...agent }: NewAgent,
  network: string,
): Promise<string | undefined> {
  if (await isAnothers(agent.tokenHash, { machineName: machine, name })) {
    return undefined;
  }
  return ask({
    ...agent,
    name: machine,
    agentName: name,
    status: "agent_waiting",
    network,
  });
}

const isInTime = gt(machineRequests.createdAt, ago(MINUTES_TO_CONNECT));

const columns = {
  id: machineRequests.id,
  code: machineRequests.code,
  name: machineRequests.name,
  system: machineRequests.system,
  status: machineRequests.status,
  agentName: machineRequests.agentName,
  runsAs: machineRequests.runsAs,
  inContainer: machineRequests.inContainer,
  rootBy: machineRequests.rootBy,
  isInTime: sql<boolean>`${isInTime}`,
  minutesAgo: sql<number>`floor(extract(epoch from now() - ${machineRequests.createdAt}) / 60)::int`,
};

/** What became of the request of the machine that has this token. */
export async function answerFor(token: string): Promise<MachineAnswer> {
  if (await findMachine(token)) return "connected";
  // The owner connected it as "Unnamed". The CLI then asks who it is, and says so.
  if (await isSignIn(token, "owners")) return "connected";
  const [request] = await db()
    .select(columns)
    .from(machineRequests)
    .where(eq(machineRequests.tokenHash, hashOf(token)));
  if (request?.status === "denied") return "denied";
  return request?.status === "waiting" && request.isInTime
    ? "waiting"
    : "expired";
}

/** The same for an agent, which asks with its own token at its own address. */
export async function agentAnswerFor(token: string): Promise<AgentAnswer> {
  if (await isSignIn(token, "agents")) return "allowed";
  const [request] = await db()
    .select(columns)
    .from(machineRequests)
    .where(eq(machineRequests.tokenHash, hashOf(token)));
  if (request?.status === "agent_denied") return "denied";
  return request?.status === "agent_waiting" && request.isInTime
    ? "waiting"
    : "expired";
}

/**
 * For the owner, by the ID that they got for a code. With the machine, once
 * it's connected, and with the agent that it counts as, if they connected it
 * as "Unnamed".
 */
export async function readMachineRequest(id: string) {
  const [request] = await db()
    .select({ ...columns, machineId: machines.id })
    .from(machineRequests)
    .leftJoin(machines, eq(machines.tokenHash, machineRequests.tokenHash))
    .where(eq(machineRequests.id, id));
  if (!request) return undefined;
  const unnamedId = request.machineId
    ? await findUnnamedOf(request.machineId)
    : undefined;
  return { ...request, unnamedId };
}

/**
 * The same for an agent that asks, with all that it says of itself. Undefined
 * for a machine's request. `reads` is the owner's own sign-ins that it could
 * read there, and only those that still count as them.
 */
export async function readAgentRequest(userId: string, id: string) {
  const [found] = await db()
    .select({
      ...columns,
      tokenHash: machineRequests.tokenHash,
      readsTokenHashes: machineRequests.readsTokenHashes,
    })
    .from(machineRequests)
    .where(
      and(eq(machineRequests.id, id), isNotNull(machineRequests.agentName)),
    );
  const { agentName, runsAs, inContainer } = found ?? {};
  if (!found || !agentName || !runsAs || inContainer == null) {
    return undefined;
  }
  const { readsTokenHashes, ...request } = found;
  const reads = await findWorking(db(), userId, readsTokenHashes ?? []);
  const unnamed = await findUnnamedWith(db(), userId, readsTokenHashes ?? []);
  return {
    ...request,
    agentName,
    runsAs,
    inContainer,
    reads,
    /** Whether it could read a sign-in that counts as "Unnamed". */
    readsUnnamed: unnamed.length > 0,
  };
}

/** The request with this code, for the owner who says that their machine shows it. */
export async function findMachineRequest(
  userId: string,
  code: string,
): Promise<{ id: string; isAgent: boolean } | "unknown" | "too_many"> {
  const isRecent = and(
    eq(wrongMachineCodes.userId, userId),
    gt(wrongMachineCodes.triedAt, ago(MINUTES_TO_CONNECT)),
  );
  if ((await db().$count(wrongMachineCodes, isRecent)) >= MOST_WRONG_CODES) {
    return "too_many";
  }
  const [request] = await db()
    .select({
      id: machineRequests.id,
      isAgent: sql<boolean>`${isNotNull(machineRequests.agentName)}`,
    })
    .from(machineRequests)
    .where(eq(machineRequests.code, code))
    .catch(withoutValues);
  if (request) return request;
  await db()
    .delete(wrongMachineCodes)
    .where(lt(wrongMachineCodes.triedAt, ago(MINUTES_TO_CONNECT)));
  await db().insert(wrongMachineCodes).values({ userId });
  return "unknown";
}

/** What the owner said a machine's sign-in is, when they connected it. */
export type ConnectedAs = "owner" | "homeConnection" | "unnamed";

/**
 * Answers a request, once, and adds the machine if the owner connected it, as
 * what they said it is. Of several answers at once, only the first counts.
 *
 * `joins` is the Unnamed that the page showed on that machine, or null, for a
 * sign-in that's connected as "Unnamed". "changed" when another is there by
 * now, or none: then the request waits on, for when they have looked again.
 */
export async function answerMachineRequest(
  userId: string,
  id: string,
  answer: ConnectedAs | "denied",
  joins: string | null = null,
): Promise<"changed" | undefined> {
  const answered = db().transaction(async (transaction) => {
    const [request] = await transaction
      .update(machineRequests)
      .set({ status: answer === "denied" ? "denied" : "connected" })
      .where(
        and(
          eq(machineRequests.id, id),
          eq(machineRequests.status, "waiting"),
          isInTime,
        ),
      )
      .returning({
        tokenHash: machineRequests.tokenHash,
        name: machineRequests.name,
        system: machineRequests.system,
      });
    if (!request || answer === "denied") return undefined;
    if (answer !== "unnamed") {
      await addMachine(transaction, userId, request, answer);
      return undefined;
    }
    const outcome = await connectAsUnnamed(transaction, userId, request, joins);
    // Takes the answer back, so the request still waits.
    return outcome === "changed" ? transaction.rollback() : undefined;
  });
  return answered.catch((error) => {
    if (error instanceof TransactionRollbackError) return "changed" as const;
    throw error;
  });
}

/** The owner's no to an agent that asks. Changes nothing for one that was answered, or for a machine's request. */
export async function denyAgentRequest(id: string): Promise<void> {
  await db()
    .update(machineRequests)
    .set({ status: "agent_denied" })
    .where(
      and(
        eq(machineRequests.id, id),
        eq(machineRequests.status, "agent_waiting"),
        isInTime,
      ),
    );
}

/**
 * The owner's Allow for an agent that asks, with what they picked. Answers the
 * request once, and makes the agent and its sign-in with it, or nothing at all.
 * `replaces` is the agent that the page showed them under this name on this
 * machine, or null. "gone" when the request was answered before or its time is
 * up, and "changed" when another agent is there by now than the one they saw:
 * see `allowSignIn`. Then the request waits on, for when they have looked again.
 */
export async function allowAgentRequest(
  userId: string,
  id: string,
  replaces: string | null,
  permissions: Permissions,
): Promise<{ agentId: string; emptied: OneRequest[] } | "gone" | "changed"> {
  return db()
    .transaction(async (transaction) => {
      const [request] = await transaction
        .update(machineRequests)
        .set({ status: "agent_allowed" })
        .where(
          and(
            eq(machineRequests.id, id),
            eq(machineRequests.status, "agent_waiting"),
            isInTime,
          ),
        )
        .returning({
          ...columns,
          tokenHash: machineRequests.tokenHash,
          readsTokenHashes: machineRequests.readsTokenHashes,
          createdAt: machineRequests.createdAt,
        });
      const { agentName, runsAs, inContainer } = request ?? {};
      if (!request || !agentName || !runsAs || inContainer == null)
        return "gone";
      const asked = {
        tokenHash: request.tokenHash,
        name: agentName,
        machineName: request.name,
        system: request.system,
        runsAs,
        inContainer,
        rootBy: request.rootBy,
        readsTokenHashes: request.readsTokenHashes ?? [],
        // Its CLI looked when it asked.
        checkedAt: request.createdAt,
      };
      const allowed = await allowSignIn(
        transaction,
        userId,
        asked,
        replaces,
        permissions,
      );
      // The request stays as it was, for another try.
      if (allowed === "changed") transaction.rollback();
      return allowed;
    })
    .catch((error) => {
      if (error instanceof TransactionRollbackError) return "changed" as const;
      throw error;
    });
}
