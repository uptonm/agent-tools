import {
  type Connector,
  type ToolContext,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { readConnection } from "./db/connections";
import { neonKeyStore } from "./db/key-store";
import { readServerApp } from "./db/server-apps";

const pick = (values: Values, names: readonly string[]): Values =>
  Object.fromEntries(
    Object.entries(values).filter(([name]) => names.includes(name)),
  );

/** What identifies this server to the connector's service. */
export async function serverAppOf({
  service,
  label,
}: Connector): Promise<Values> {
  const app = await readServerApp(service);
  if (app) return app;
  throw new ToolError(
    "missing_key",
    `This server has no ${label} app yet. The owner adds it on the Server setup page.`,
  );
}

/** The connection, and what the client needs of the server's app. */
async function readConnected(
  userId: string,
  connector: Connector,
): Promise<Values> {
  const { service, label, connection } = connector;
  if (!connection) return {};
  const app = await serverAppOf(connector);
  const connected = await readConnection(userId, service);
  if (!connected) {
    throw new ToolError(
      "missing_key",
      `${label} isn't connected. Connect it on the Connectors page.`,
    );
  }
  return { ...pick(app, connection.app.forTools), ...connected };
}

/** What one connector's tools get to work with: this user's values for this service, to read. */
export function toolContext(userId: string, connector: Connector): ToolContext {
  return {
    userId,
    keys: {
      async read(askedUser, askedService) {
        const { service, fields } = connector;
        if (askedUser !== userId || askedService !== service) {
          throw new Error(`${service} asked for keys that aren't its own.`);
        }
        const saved = await neonKeyStore.read(userId, service);
        return {
          ...pick(saved, Object.keys(fields)),
          ...(await readConnected(userId, connector)),
        };
      },
    },
  };
}
