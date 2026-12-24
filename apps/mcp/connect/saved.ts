import { type Connector, ToolError, type Values } from "@agent-tools/internal";
import { neonKeyStore } from "../db/key-store";
import { readServerApp } from "../db/server-apps";

/** Only the named values. The others stay out of a connector's reach. */
export const pick = (values: Values, names: readonly string[]): Values =>
  Object.fromEntries(
    Object.entries(values).filter(([name]) => names.includes(name)),
  );

/** What identifies this server to the connector's service. Empty when the service needs nothing. */
export async function serverAppOf({
  service,
  label,
  connection,
}: Connector): Promise<Values> {
  if (!connection?.app) return {};
  const app = await readServerApp(service);
  if (app) return app;
  throw new ToolError(
    "missing_key",
    `This server has no ${label} app yet. The owner adds it on the Server setup page.`,
  );
}

/** What this user typed in for the connector. */
export async function settingsOf(
  userId: string,
  { service, fields }: Connector,
): Promise<Values> {
  return pick(await neonKeyStore.read(userId, service), Object.keys(fields));
}
