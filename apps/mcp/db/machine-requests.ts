import { randomInt } from "node:crypto";
import type { MachineAnswer, NewMachine } from "@agent-tools/internal";
import { and, DrizzleQueryError, eq, gt, lt, sql } from "drizzle-orm";
import { db } from "./client";
import { hashOf } from "./hash";
import { findMachine } from "./machines";
import { machineRequests, machines, wrongMachineCodes } from "./schema";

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

/** Without vowels, so no words. None looks like a digit or like another one. */
const LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
const LENGTH = 8;

const ago = (minutes: number) => sql`now() - ${`${minutes} minutes`}::interval`;

const newCode = () =>
  Array.from({ length: LENGTH }, () => LETTERS[randomInt(LETTERS.length)]).join(
    "",
  );

/** As people read and compare it. */
const inTwoHalves = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

/** A code as somebody typed it, or as it's in a link. Undefined when it can't be one. */
export function readCode(typed: string): string | undefined {
  const code = typed.toUpperCase().replace(/[\s-]/g, "");
  const isCode =
    code.length === LENGTH && [...code].every((each) => LETTERS.includes(each));
  return isCode ? inTwoHalves(code) : undefined;
}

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

/**
 * Saves that a machine asks to be connected. Returns the code for the owner, or
 * undefined for a token that has asked before.
 */
export async function askForMachine(
  { tokenHash, name, system }: NewMachine,
  network: string,
): Promise<string | undefined> {
  const [request] = await db()
    .insert(machineRequests)
    .values({
      code: inTwoHalves(newCode()),
      tokenHash,
      name,
      system,
      network,
    })
    .onConflictDoNothing()
    .returning({ code: machineRequests.code })
    .catch(withoutValues);
  await tidyMachineRequests(network);
  return request?.code;
}

const isInTime = gt(machineRequests.createdAt, ago(MINUTES_TO_CONNECT));

const columns = {
  id: machineRequests.id,
  code: machineRequests.code,
  name: machineRequests.name,
  system: machineRequests.system,
  status: machineRequests.status,
  isInTime: sql<boolean>`${isInTime}`,
  minutesAgo: sql<number>`floor(extract(epoch from now() - ${machineRequests.createdAt}) / 60)::int`,
};

/** What became of the request of the machine that has this token. */
export async function answerFor(token: string): Promise<MachineAnswer> {
  if (await findMachine(token)) return "connected";
  const [request] = await db()
    .select(columns)
    .from(machineRequests)
    .where(eq(machineRequests.tokenHash, hashOf(token)));
  if (request?.status === "denied") return "denied";
  return request?.status === "waiting" && request.isInTime
    ? "waiting"
    : "expired";
}

/** For the owner, by the ID that they got for a code. */
export async function readMachineRequest(id: string) {
  const [request] = await db()
    .select(columns)
    .from(machineRequests)
    .where(eq(machineRequests.id, id));
  return request;
}

/** The request with this code, for the owner who says that their machine shows it. */
export async function findMachineRequest(
  userId: string,
  code: string,
): Promise<{ id: string } | "unknown" | "too_many"> {
  const isRecent = and(
    eq(wrongMachineCodes.userId, userId),
    gt(wrongMachineCodes.triedAt, ago(MINUTES_TO_CONNECT)),
  );
  if ((await db().$count(wrongMachineCodes, isRecent)) >= MOST_WRONG_CODES) {
    return "too_many";
  }
  const [request] = await db()
    .select({ id: machineRequests.id })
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

/**
 * Answers a request, once, and adds the machine if the owner connected it. Of
 * several answers at once, only the first counts.
 */
export async function answerMachineRequest(
  userId: string,
  id: string,
  answer: "connected" | "denied",
): Promise<void> {
  await db().transaction(async (transaction) => {
    const [request] = await transaction
      .update(machineRequests)
      .set({ status: answer })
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
    if (!request || answer === "denied") return;
    await transaction.insert(machines).values({ userId, ...request });
  });
}
