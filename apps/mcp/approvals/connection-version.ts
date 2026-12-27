import type { OwnPart, Service } from "@agent-tools/internal";
import { listConnections } from "../db/connections";
import { NOTIFICATIONS, personalVersion } from "../db/github-personal";
import { listSavedFields } from "../db/key-store";

async function versionParts(userId: string) {
  const [connected, saved] = await Promise.all([
    listConnections(userId),
    listSavedFields(userId),
  ]);
  const connections = new Map<string, Date>(connected);
  const versionOf = (name: Service | OwnPart) => [
    connections.get(name) ?? null,
    ...saved
      .filter((each) => each.service === name)
      .map(({ field, updatedAt }) => `${field} ${updatedAt.toISOString()}`)
      .sort(),
  ];
  return { connected, versionOf };
}

export async function artifactConnectionVersion(userId: string) {
  const { connected, versionOf } = await versionParts(userId);
  return {
    version: JSON.stringify([versionOf("cloudflare"), versionOf("vercel")]),
    cloudflareConnectedAt: connected.get("cloudflare"),
  };
}

/** Changes when the owner reconnects or edits a service the request depends on. */
export async function connectionVersion(
  userId: string,
  service: Service | OwnPart,
  apiVersion?: number,
  tool?: string,
): Promise<string> {
  if (service === "artifacts")
    return (await artifactConnectionVersion(userId)).version;
  const { versionOf } = await versionParts(userId);
  return JSON.stringify([
    ...versionOf(service === "specs" ? "github" : service),
    ...(service === "github" && tool === NOTIFICATIONS
      ? [(await personalVersion(userId)) ?? null]
      : []),
    ...(apiVersion === undefined ? [] : [apiVersion]),
  ]);
}
