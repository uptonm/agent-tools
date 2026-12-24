import { randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { join } from "node:path";
import EmbeddedPostgres from "embedded-postgres";

export async function freePort(): Promise<number> {
  const server = createServer().listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  await new Promise((resolve) => server.close(resolve));
  if (address === null || typeof address === "string") throw new Error("port");
  return address.port;
}

/** A real Postgres with an empty database, in `folder`. */
export async function startPostgres(folder: string) {
  const port = await freePort();
  const password = randomBytes(8).toString("hex");
  const postgres = new EmbeddedPostgres({
    databaseDir: join(folder, "postgres"),
    port,
    user: "postgres",
    password,
    persistent: false,
    // Bun skips the install script that would do this.
    autoRehydrateSymlinks: true,
    onLog: () => {},
  });
  await postgres.initialise();
  await postgres.start();
  await postgres.createDatabase("agent_tools");
  const url = `postgres://postgres:${password}@127.0.0.1:${port}/agent_tools`;
  return { url, stop: () => postgres.stop() };
}
