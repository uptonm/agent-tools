import {
  type Answer,
  type Connector,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { attempt } from "./attempt";
import {
  readConnection,
  removeConnection,
  saveConnection,
} from "./db/connections";
import {
  createPending,
  forgetPending,
  keepPending,
  readPending,
  takePending,
} from "./pending";
import { serverAppOf } from "./tool-context";

/** Connecting a service by installing the server's app on the user's account there. */

/** Picking what the app may reach takes longer than a sign-in. */
const MINUTES_TO_INSTALL = 60;

function connectionOf({ connection, label }: Connector) {
  if (!connection) throw new Error(`${label} has no app to install.`);
  return connection;
}

/** Saves where the app is installed. False when it isn't yet. */
async function findAndSave(
  userId: string,
  connector: Connector,
  app: Values,
  answer?: Answer,
): Promise<boolean> {
  const found = await connectionOf(connector).find(app, answer);
  if (found) await saveConnection(userId, connector.service, found);
  return found !== undefined;
}

/** Returns the service's page to go to, or null when the app was installed already and is now connected. */
export function startConnecting(userId: string, connector: Connector) {
  return attempt(async () => {
    const { service } = connector;
    const app = await serverAppOf(connector);
    if (await findAndSave(userId, connector, app)) return null;
    const pending = await createPending(service);
    const page = await connectionOf(connector).installPage(app, pending);
    await keepPending(userId, service, pending, MINUTES_TO_INSTALL);
    return page;
  });
}

/** For when the service sends the browser back. */
export function finishConnecting(
  userId: string,
  connector: Connector,
  sent: URLSearchParams,
) {
  return attempt(async () => {
    const { service, label } = connector;
    const { verifier, redirectUri } = await takePending(
      userId,
      service,
      sent.get("state") ?? "",
    );
    const app = await serverAppOf(connector);
    const code = sent.get("code") ?? undefined;
    const answer = { code, verifier, redirectUri };
    if (!(await findAndSave(userId, connector, app, answer))) {
      throw new ToolError(
        "missing_key",
        `${label} was not connected, because the app isn't installed there.`,
      );
    }
  });
}

/**
 * For when the user comes back alone, because the service doesn't send them.
 * Only does something in a browser that pressed Connect and hasn't finished.
 */
export async function pickUpConnection(
  userId: string,
  connector: Connector,
): Promise<void> {
  const { service, connection } = connector;
  if (!connection || !(await readPending(userId, service))) return;
  if (await readConnection(userId, service)) return;
  // When it fails, the page still has its Connect button, which says why.
  await attempt(async () =>
    findAndSave(userId, connector, await serverAppOf(connector)),
  );
}

/** Only forgets it here. The app stays installed at the service. */
export async function disconnectApp(
  userId: string,
  { service }: Connector,
): Promise<void> {
  // Or the page would pick it up again.
  await forgetPending(service);
  await removeConnection(userId, service);
}
