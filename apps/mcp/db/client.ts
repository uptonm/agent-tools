import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { settings } from "../server/settings";

function connect() {
  const pool = new Pool({ connectionString: settings().DATABASE_URL });
  // Closes idle connections before Vercel suspends the function.
  attachDatabasePool(pool);
  return drizzle({ client: pool });
}

let connected: ReturnType<typeof connect> | undefined;

/** The only connection to Neon. Opened on first use. */
export function db() {
  connected ??= connect();
  return connected;
}
