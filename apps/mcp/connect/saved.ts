import {
  type Connector,
  type Service,
  ToolError,
  type Values,
} from "@agent-tools/internal";
import { neonKeyStore } from "../db/key-store";
import { appSetting } from "../server/settings";

/** Only the named values. The others stay out of a connector's reach. */
export const pick = (values: Values, names: readonly string[]): Values =>
  Object.fromEntries(
    Object.entries(values).filter(([name]) => names.includes(name)),
  );

/** `LINEAR_CLIENT_ID` holds the `clientId` of Linear's app. */
const settingNameOf = (service: Service, field: string): string =>
  `${service}_${field.replace(/[A-Z]/g, "_$&")}`
    .replaceAll("-", "_")
    .toUpperCase();

/** The settings that hold this server's app at a service. */
export const settingNamesOf = ({ service, connection }: Connector): string[] =>
  (connection?.app?.fields ?? []).map((field) => settingNameOf(service, field));

/** This server's app at a service, as far as it's set, and the settings that aren't. */
export function readServerApp({ service, connection }: Connector) {
  const app: Record<string, string> = {};
  const missing: string[] = [];
  for (const field of connection?.app?.fields ?? []) {
    const name = settingNameOf(service, field);
    const value = appSetting(name);
    if (value) app[field] = value;
    else missing.push(name);
  }
  return { app, missing };
}

/** Whether this server can connect the service. Always, if that takes no app. */
export const hasServerApp = (connector: Connector): boolean =>
  readServerApp(connector).missing.length === 0;

/** What identifies this server to the connector's service. Empty when the service needs nothing. */
export function serverAppOf(connector: Connector): Values {
  const { app, missing } = readServerApp(connector);
  if (missing.length === 0) return app;
  throw new ToolError(
    "missing_key",
    `${connector.label} isn't available on this server.`,
  );
}

/** What this user typed in for the connector. */
export async function settingsOf(
  userId: string,
  { service, fields }: Connector,
): Promise<Values> {
  return pick(await neonKeyStore.read(userId, service), Object.keys(fields));
}
