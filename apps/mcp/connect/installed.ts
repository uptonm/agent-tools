import {
  type Answer,
  type Connector,
  type InstalledApp,
  ToolError,
} from "@agent-tools/internal";
import { attempt } from "../attempt";
import {
  readConnection,
  removeConnection,
  saveConnection,
} from "../db/connections";
import {
  createPending,
  forgetPending,
  issuerIn,
  keepPending,
  readPending,
  takePending,
} from "./pending";
import { serverAppOf } from "./saved";
import type { Way } from "./way";

/** Connecting a service by installing the server's app on the user's account there. */

/** Picking what the app may reach takes longer than a sign-in. */
const MINUTES_TO_INSTALL = 60;

function appOf({ connection, label }: Connector): InstalledApp {
  if (connection?.kind !== "installed") {
    throw new Error(`${label} has no app to install.`);
  }
  return connection;
}

/** Saves where the app is installed. False when it isn't yet. */
async function findAndSave(
  userId: string,
  connector: Connector,
  answer?: Answer,
): Promise<boolean> {
  const app = await serverAppOf(connector);
  const found = await appOf(connector).find(app, answer);
  if (found) await saveConnection(userId, connector.service, found);
  return found !== undefined;
}

export const installed: Way = {
  async start(userId, connector) {
    if (await findAndSave(userId, connector)) return null;
    const { service } = connector;
    const pending = await createPending(service);
    const app = await serverAppOf(connector);
    const page = await appOf(connector).installPage(app, pending);
    await keepPending(userId, service, pending, MINUTES_TO_INSTALL);
    return page;
  },

  async finish(userId, connector, sent) {
    const { service, label } = connector;
    const state = sent.get("state") ?? "";
    const { verifier, redirectUri } = await takePending(userId, service, state);
    const code = sent.get("code") ?? undefined;
    const issuer = issuerIn(sent);
    const answer = { code, issuer, verifier, redirectUri };
    if (!(await findAndSave(userId, connector, answer))) {
      throw new ToolError(
        "missing_key",
        `${label} was not connected, because the app isn't installed there.`,
      );
    }
  },

  /** Only forgets it here. */
  async disconnect(userId, connector) {
    const { service, label } = connector;
    // Or the page would pick it up again.
    await forgetPending(service);
    await removeConnection(userId, service);
    return {
      text: `${label} is disconnected here. The app is still installed on ${label}, until you remove it there.`,
      link: appOf(connector).managePage,
    };
  },
};

/**
 * For when the user comes back alone, because the service doesn't send them.
 * Only does something in a browser that pressed Connect and hasn't finished.
 */
export async function pickUpConnection(
  userId: string,
  connector: Connector,
): Promise<void> {
  const { service, connection } = connector;
  if (connection?.kind !== "installed") return;
  if (!(await readPending(userId, service))) return;
  if (await readConnection(userId, service)) return;
  // When it fails, the page still has its Connect button, which says why.
  await attempt(() => findAndSave(userId, connector));
}
