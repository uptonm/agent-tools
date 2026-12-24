import { github } from "@agent-tools/github";
import { settings } from "../settings";
import { db } from "./client";
import { saveConnection } from "./connections";
import { neonKeyStore } from "./key-store";
import { readServerApp, saveServerApp } from "./server-apps";

/**
 * Moves the GitHub App that the owner saved among their own keys to the
 * server's apps, and connects them to it. Runs in the deploy, because only
 * code that holds the encryption key can do it.
 *
 * Safe to run again: once the server has an App, this does nothing. So it's
 * saved last, and a run that broke off starts over. If it fails, the deploy
 * stops and the old version stays up. The old rows stay for a rollback.
 */
async function move(): Promise<string> {
  const { connection, service } = github;
  if (!connection) throw new Error("GitHub has no App to install.");
  if (await readServerApp(service)) return "Nothing to move.";

  const { OWNER_USER_ID } = settings();
  const { appId, privateKey } = await neonKeyStore.read(OWNER_USER_ID, service);
  if (!appId || !privateKey) return "Nothing to move.";

  const app = { appId, privateKey };
  const found = await connection.find(app);
  if (found) await saveConnection(OWNER_USER_ID, service, found);
  await saveServerApp(service, app);
  return found ? "Moved and connected." : "Moved, but not installed anywhere.";
}

console.log(`GitHub App: ${await move()}`);
await db().$client.end();
