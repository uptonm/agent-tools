import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Pool } from "pg";
import { OWNER } from "./fake-clerk";
import { startPostgres } from "./postgres";

const HOSTED_APP = join(import.meta.dir, "../apps/mcp");

/**
 * An empty, real Postgres and the settings for the hosted app's own code to
 * run on in this process, without a build. Import that code after this.
 */
export async function startInProcess() {
  const folder = await mkdtemp(join(tmpdir(), "agent-tools-in-process-"));
  const postgres = await startPostgres(folder);
  async function stopPostgres() {
    await postgres.stop();
    await rm(folder, { recursive: true });
  }
  Object.assign(process.env, {
    DATABASE_URL: postgres.url,
    DATABASE_URL_UNPOOLED: postgres.url,
    KEY_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    OWNER_USER_ID: OWNER,
    VERCEL_PROJECT_PRODUCTION_URL: "tools.example.com",
    NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test",
    // A service without its app isn't offered to anyone.
    LINEAR_CLIENT_ID: "client",
    LINEAR_CLIENT_SECRET: "secret",
  });
  const { exitCode, stderr } = Bun.spawnSync(
    [process.execPath, "db/migrate.ts"],
    { cwd: HOSTED_APP, env: process.env },
  );
  if (exitCode !== 0) {
    // The caller has no `stop` yet.
    await stopPostgres();
    throw new Error(stderr.toString());
  }
  const { db } = await import("../apps/mcp/db/client");
  const database = new Pool({ connectionString: postgres.url });
  const pools = [database, db().$client];
  for (const pool of pools) {
    // Postgres may stop before a connection that just ended is gone.
    pool.on("error", () => {});
  }
  return {
    database,
    async stop() {
      await Promise.all(pools.map((pool) => pool.end()));
      await stopPostgres();
    },
  };
}
