import { isUnnamedName, ToolError } from "@agent-tools/internal";
import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { db } from "./client";
import { agentProfiles } from "./schema/agent-profiles";
import { agents, pauses, signInPauses } from "./schema/agents";

type Agent = { userId: string; agentId: string };
type Profile = Omit<typeof agentProfiles.$inferSelect, "agentId">;

/** Separate from listAgents: no profile data in sign-ins or tool responses. */
export async function listAgentProfiles(
  userId: string,
  agentId?: string,
): Promise<Map<string, Profile>> {
  try {
    const rows = await db()
      .select({ profile: agentProfiles })
      .from(agents)
      .innerJoin(agentProfiles, eq(agentProfiles.agentId, agents.id))
      .where(
        and(
          eq(agents.userId, userId),
          agentId ? eq(agents.id, agentId) : undefined,
        ),
      );
    return new Map(
      rows.map(({ profile: { agentId: id, ...values } }) => [id, values]),
    );
  } catch (error) {
    // The page can run before the additive profile migration has rolled out.
    if (error instanceof Error && Object(error.cause).code === "42P01")
      return new Map();
    throw error;
  }
}

function active(
  { userId, agentId }: Agent,
  database: Pick<ReturnType<typeof db>, "select"> = db(),
) {
  return database
    .select({ name: agents.name })
    .from(agents)
    .leftJoin(pauses, eq(pauses.userId, agents.userId))
    .leftJoin(signInPauses, eq(signInPauses.userId, agents.userId))
    .where(
      and(
        eq(agents.id, agentId),
        eq(agents.userId, userId),
        isNotNull(agents.allowedAt),
        isNull(agents.disconnectedAt),
        isNull(agents.pausedAt),
        isNull(pauses.userId),
        isNull(signInPauses.userId),
      ),
    );
}

function requireNamed(row?: { name: string }) {
  if (!row || isUnnamedName(row.name)) {
    throw new ToolError(
      "not_allowed",
      "Only an active, named agent can update its own profile.",
    );
  }
}

/** Check before fetching any external picture, then again under the row lock. */
export async function checkProfileAgent(agent: Agent) {
  const [row] = await active(agent);
  requireNamed(row);
}

export async function saveAgentProfile(
  agent: Agent,
  changes: Partial<Profile>,
) {
  await db().transaction(async (transaction) => {
    const { agentId, userId } = agent;
    const [row] = await active(agent, transaction).for("no key update", {
      of: agents,
    });
    requireNamed(row);
    if (changes.displayName) {
      // Concurrent choices of the same name by two of this owner's agents
      // must not both pass. Never reveal whose name was already taken.
      await transaction.execute(
        sql`select pg_advisory_xact_lock(hashtextextended(${`profile/${userId}`}, 0))`,
      );
      const [taken] = await transaction
        .select({ id: agents.id })
        .from(agents)
        .leftJoin(agentProfiles, eq(agentProfiles.agentId, agents.id))
        .where(
          and(
            eq(agents.userId, userId),
            ne(agents.id, agentId),
            isNull(agents.disconnectedAt),
            or(
              sql`lower(${agents.name}) = lower(${changes.displayName})`,
              sql`lower(${agentProfiles.displayName}) = lower(${changes.displayName})`,
            ),
          ),
        )
        .limit(1);
      if (taken)
        throw new ToolError(
          "invalid_input",
          "Choose a different display name.",
        );
    }
    await transaction
      .insert(agentProfiles)
      .values({ agentId, ...changes })
      .onConflictDoUpdate({ target: agentProfiles.agentId, set: changes });
  });
}
