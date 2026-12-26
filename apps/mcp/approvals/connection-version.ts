import type { OwnPart, Service } from "@agent-tools/internal";
import { listConnections } from "../db/connections";
import { listSavedFields } from "../db/key-store";

/** Changes when the owner reconnects or edits a service the request depends on. */
export async function connectionVersion(
  userId: string,
  service: Service | OwnPart,
  apiVersion?: number,
): Promise<string> {
  const [connected, saved] = await Promise.all([
    listConnections(userId),
    listSavedFields(userId),
  ]);
  const connections = new Map<string, unknown>(connected);
  const versionOf = (name: Service | OwnPart) => [
    connections.get(name) ?? null,
    ...saved
      .filter((each) => each.service === name)
      .map(({ field, updatedAt }) => `${field} ${updatedAt.toISOString()}`)
      .sort(),
  ];
  if (service === "artifacts")
    return JSON.stringify([versionOf("cloudflare"), versionOf("vercel")]);
  return JSON.stringify([
    ...versionOf(service),
    ...(apiVersion === undefined ? [] : [apiVersion]),
  ]);
}
