import {
  type Answer,
  type Connector,
  type InstalledApp,
  ToolError,
} from "@agent-tools/internal";
import {
  readConnection,
  removeConnection,
  saveConnection,
} from "../db/connections";
import { attempt } from "../server/attempt";
import {
  createPending,
  forgetPending,
  issuerIn,
  keepPending,
  readPending,
  takePending,
  takeWithoutState,
} from "./pending";
import { serverAppOf } from "./saved";
import type { Way } from "./way";

/** Connecting a service by installing the server's app on the user's account there. */

/** Picking what the app may reach takes longer than a sign-in. */
const MINUTES_TO_INSTALL = 60;
/** Less, for a service that may leave out the state. */
const MINUTES_WITHOUT_STATE = 15;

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
  const app = serverAppOf(connector);
  const found = await appOf(connector).find(app, answer);
  if (found) await saveConnection(userId, connector.service, found);
  return found !== undefined;
}

/** What this browser started, if the answer can be to that. */
function takeStarted(
  userId: string,
  connector: Connector,
  sent: URLSearchParams,
) {
  const { service } = connector;
  const state = sent.get("state");
  return state === null && appOf(connector).mayLeaveOutState
    ? takeWithoutState(userId, service)
    : takePending(userId, service, state ?? "");
}

/** Where the service wants the browser to go on to. Anyone can write one into an address, so only its own pages count. */
function nextIn(
  connector: Connector,
  sent: URLSearchParams,
): string | undefined {
  const { nextOrigin } = appOf(connector);
  const next = sent.get("next") ?? "";
  if (!nextOrigin || !URL.canParse(next)) return undefined;
  const { origin, href } = new URL(next);
  return origin === nextOrigin ? href : undefined;
}

export const installed: Way = {
  async start(userId, connector) {
    if (await findAndSave(userId, connector)) return null;
    const { service } = connector;
    const pending = await createPending(service);
    const app = serverAppOf(connector);
    const connection = appOf(connector);
    const page = await connection.installPage(app, pending);
    const minutes = connection.mayLeaveOutState
      ? MINUTES_WITHOUT_STATE
      : MINUTES_TO_INSTALL;
    await keepPending(userId, service, pending, minutes);
    return page;
  },

  async finish(userId, connector, sent) {
    const { verifier, redirectUri } = await takeStarted(
      userId,
      connector,
      sent,
    );
    const code = sent.get("code") ?? undefined;
    const issuer = issuerIn(sent);
    const answer = { code, issuer, verifier, redirectUri };
    if (!(await findAndSave(userId, connector, answer))) {
      throw new ToolError(
        "missing_key",
        `${connector.label} was not connected, because the app isn't installed there.`,
      );
    }
    return nextIn(connector, sent);
  },

  /** Only forgets it here. */
  async disconnect(userId, connector) {
    const { service, label } = connector;
    // Or the page would pick it up again.
    await forgetPending(service);
    const empty = await removeConnection(userId, service);
    return {
      empty,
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
