import { AsyncLocalStorage } from "node:async_hooks";
import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { settings } from "../server/settings";

function connect(daemon = false) {
  const pool = new Pool({
    connectionString: settings().DATABASE_URL,
    ...(daemon && { max: 2, idleTimeoutMillis: 1000, allowExitOnIdle: true }),
  });
  if (daemon)
    pool.on("error", () =>
      console.error("An idle daemon database connection closed."),
    );
  // Closes idle connections before Vercel suspends the function.
  attachDatabasePool(pool);
  return drizzle({ client: pool });
}

let connected: ReturnType<typeof connect> | undefined;
let reserved: ReturnType<typeof connect> | undefined;
const checkingDaemon = new AsyncLocalStorage<boolean>();

/** OAuth refresh and queue dispatch hold locks across a tunnel call. Other
 * attempts waiting for those locks can occupy every regular connection.
 * Keep both the live authorization checks and the daemon's check-in independent.
 * No transaction on this pool ever waits for a tunnel or a dispatch lock. */
export function withDaemonDatabase<T>(run: () => Promise<T>): Promise<T> {
  return checkingDaemon.run(true, run);
}

export function db() {
  if (checkingDaemon.getStore()) {
    reserved ??= connect(true);
    return reserved;
  }
  connected ??= connect();
  return connected;
}
