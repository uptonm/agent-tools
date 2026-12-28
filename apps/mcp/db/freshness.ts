import { sql } from "drizzle-orm";
import { statusNow } from "./approvals";
import { db } from "./client";
import { pauses } from "./schema/agents";
import { approvals } from "./schema/approvals";
import { decisions } from "./schema/decisions";
import { queueSettings, runs, tasks } from "./schema/queue";

/**
 * A change hint, never an authorization or action version. PostgreSQL gives
 * each replacement row a new xmin. Include identity so swaps and deletes
 * count too, and effective expiry even when cleanup hasn't run. Only the
 * digest leaves Postgres. Read BEFORE rendering so races cause a recheck.
 */
export async function pageVersion(userId: string, page: "tasks" | "approvals") {
  const questions = sql`(select string_agg(id::text || xmin::text ||
    coalesce((ends_at <= now())::text, ''), ',' order by id)
    from ${decisions} where user_id = ${userId})`;
  const rows =
    page === "approvals"
      ? sql`
    (select string_agg(id::text || xmin::text || ${statusNow}, ',' order by id)
      from ${approvals} where user_id = ${userId})`
      : sql`
    (select string_agg(id::text || xmin::text, ',' order by id)
      from ${runs} where user_id = ${userId}),
    (select string_agg(id::text || xmin::text, ',' order by id)
      from ${tasks} where user_id = ${userId}),
    (select xmin::text from ${queueSettings} where user_id = ${userId}),
    (select xmin::text from ${pauses} where user_id = ${userId})`;
  const result = await db().execute<{ version: string }>(sql`
    select md5(json_build_array(${questions}, ${rows})::text) as version`);
  const [row] = result.rows;
  if (!row) throw new Error("Missing page version");
  return row.version;
}
