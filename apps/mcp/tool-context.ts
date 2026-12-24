import {
  type Connector,
  type ToolContext,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { readAccessToken } from "./connect/oauth-tokens";
import { pick, serverAppOf, settingsOf } from "./connect/saved";
import { readConnection } from "./db/connections";
import { neonKeyStore } from "./db/key-store";
import { ownHosts } from "./own-hosts";

/** What the user approved. Of an OAuth sign-in, tools get only a token that expires. */
async function readApproved(
  userId: string,
  connector: Connector,
): Promise<Values | undefined> {
  const { service, connection } = connector;
  if (connection?.kind !== "oauth") return readConnection(userId, service);
  const accessToken = await readAccessToken(userId, connector, connection);
  return accessToken === undefined ? undefined : { accessToken };
}

/** The key that the user saved before there was a Connect button. Undefined unless it's complete. */
async function readOldFields(
  userId: string,
  { service, connection }: Connector,
): Promise<Values | undefined> {
  const names = connection?.oldFields;
  if (!names) return undefined;
  const old = pick(await neonKeyStore.read(userId, service), names);
  return names.every((name) => old[name]) ? old : undefined;
}

/** The connection, and what the client needs of the server's app. */
async function readConnected(
  userId: string,
  connector: Connector,
): Promise<Values> {
  const { label, connection } = connector;
  if (!connection) return {};
  const approved = await readApproved(userId, connector);
  if (!approved) {
    const old = await readOldFields(userId, connector);
    if (old) return old;
    // Says so when that's what is missing.
    await serverAppOf(connector);
    throw new ToolError(
      "missing_key",
      `${label} isn't connected. Connect it on the Connectors page.`,
    );
  }
  const app = await serverAppOf(connector);
  return { ...pick(app, connection.app?.forTools ?? []), ...approved };
}

/** What one connector's tools get to work with: this user's values for this service, to read. */
export function toolContext(userId: string, connector: Connector): ToolContext {
  return {
    userId,
    ownHosts: () => ownHosts(userId),
    keys: {
      async read(askedUser, askedService) {
        const { service } = connector;
        if (askedUser !== userId || askedService !== service) {
          throw new Error(`${service} asked for keys that aren't its own.`);
        }
        return {
          ...(await settingsOf(userId, connector)),
          ...(await readConnected(userId, connector)),
        };
      },
    },
  };
}
