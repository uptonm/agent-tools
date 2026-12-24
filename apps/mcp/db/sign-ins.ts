import { and, eq } from "drizzle-orm";
import type { Permissions } from "../access/permissions";
import type { AgentCaller } from "../auth/caller";
import {
  letInFromCli,
  seeAgentHere,
  startOverFromCli,
  type Transaction,
} from "./agents";
import { db } from "./client";
import { hashOf } from "./hash";
import { agentSignIns } from "./schema/sign-ins";
import type { OneRequest } from "./suggestions";

/** What an agent's CLI said when it asked. All of it is a claim, and the owner saw it before they allowed it. */
export type AskedSignIn = Omit<
  typeof agentSignIns.$inferInsert,
  "agentId" | "userId" | "createdAt"
>;

/** What `agents.returns_to` holds for these. The version before this one shows it after "Returns to". */
const placeOf = ({ machineName, runsAs }: AskedSignIn) =>
  `the CLI on ${machineName}, as ${runsAs}`;

const named = (userId: string, { machineName, name }: AskedSignIn) =>
  and(
    eq(agentSignIns.userId, userId),
    eq(agentSignIns.machineName, machineName),
    eq(agentSignIns.name, name),
  );

/**
 * The owner's Allow for an agent on a machine, with what they picked. Nothing
 * but this makes a sign-in. Where an agent has this name on this machine
 * already, it stays one entry: the row gets the new token, so the old one never
 * works again, and it starts over with what was picked now. `emptied` is for
 * `withdrawEmpty`.
 */
export async function allowSignIn(
  transaction: Transaction,
  userId: string,
  asked: AskedSignIn,
  permissions: Permissions,
): Promise<{ agentId: string; emptied: OneRequest[] }> {
  const identity = { name: asked.name, returnsTo: placeOf(asked) };
  const [there] = await transaction
    .select({ agentId: agentSignIns.agentId })
    .from(agentSignIns)
    .where(named(userId, asked))
    .for("update");
  if (!there) {
    const agentId = await letInFromCli(
      transaction,
      userId,
      identity,
      permissions,
    );
    await transaction
      .insert(agentSignIns)
      .values({ agentId, userId, ...asked });
    return { agentId, emptied: [] };
  }
  const { agentId } = there;
  const emptied = await startOverFromCli(
    transaction,
    userId,
    agentId,
    identity,
    permissions,
  );
  await transaction
    .update(agentSignIns)
    .set(asked)
    .where(eq(agentSignIns.agentId, agentId));
  return { agentId, emptied };
}

/**
 * The agent that a token belongs to, as it is now, with its machine next to it.
 * Marks it as seen. Undefined for a token that nobody has, and once the agent
 * is disconnected: that's the one thing that ends it, as for every agent.
 */
export async function seeSignIn(
  token: string,
): Promise<AgentCaller | undefined> {
  const [signIn] = await db()
    .select()
    .from(agentSignIns)
    .where(eq(agentSignIns.tokenHash, hashOf(token)));
  const agent = signIn && (await seeAgentHere(signIn.userId, signIn.agentId));
  return (
    agent && {
      ...agent,
      machine: { name: signIn.machineName, runsAs: signIn.runsAs },
    }
  );
}
