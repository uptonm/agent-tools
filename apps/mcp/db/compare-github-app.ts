import { createHash, createPublicKey } from "node:crypto";
import { findConnector } from "../check-connector";
import { readServerApp } from "../connect/saved";
import { db } from "./client";
import { openValues } from "./sealed-values";

/**
 * For one deploy: migration 0010 drops `server_apps`, which has GitHub's App ID
 * and private key. This runs right before it, and stops the deploy unless the
 * settings have the same ones. Prints no value and no fingerprint. Delete it
 * once the table is gone.
 */

/** The same for one key, however its text is wrapped. */
const fingerprintOf = (privateKey: string | undefined) =>
  createHash("sha256")
    .update(
      createPublicKey(privateKey ?? "").export({ type: "spki", format: "der" }),
    )
    .digest("hex");

/** What's wrong, or undefined when nothing would be lost. */
async function findProblem(): Promise<string | undefined> {
  const pool = db().$client;
  const table = await pool.query("select to_regclass('server_apps') as name");
  if (!table.rows[0]?.name) return undefined;
  const { rows } = await pool.query(
    "select service, encrypted_values from server_apps",
  );
  if (rows.length === 0) return undefined;
  if (rows.some(({ service }) => service !== "github")) {
    return "It has another service than GitHub.";
  }
  const github = findConnector("github");
  if (!github) return "GitHub isn't in the catalog.";
  const saved = openValues("server/app/github", rows[0].encrypted_values);
  const { app } = readServerApp(github);
  if (saved.appId !== app.appId) return "The App ID is another one.";
  return fingerprintOf(saved.privateKey) === fingerprintOf(app.privateKey)
    ? undefined
    : "The private key is another one.";
}

let problem: string | undefined;
try {
  problem = await findProblem();
} catch {
  // Without the reason, in case it quotes a value.
  problem = "It couldn't be compared.";
}
await db().$client.end();
if (problem) {
  console.error(`server_apps stays, and the deploy stops. ${problem}`);
  process.exit(1);
}
console.log("server_apps has nothing that the settings don't have.");
