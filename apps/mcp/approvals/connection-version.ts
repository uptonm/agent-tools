import { personalRoute } from "@agent-tools/github/personal";
import type { OwnPart, Service } from "@agent-tools/internal";
import { listConnections } from "../db/connections";
import { personalMetadata, personalTokenExpired } from "../db/github-personal";
import { listSavedFields } from "../db/key-store";
import { TASK_COMMENT_TOOLS, TASK_EDITS } from "../queue/tool-names";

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

/** Pair the approval fingerprint and the exact token version from one metadata read. */
export async function githubPersonalVersion(
  userId: string,
  tool: string,
  apiVersion?: number,
) {
  const [{ versionOf }, metadata] = await Promise.all([
    versionParts(userId),
    personalMetadata(userId),
  ]);
  const version =
    metadata?.scopes && !personalTokenExpired(metadata.expiry)
      ? metadata.version
      : undefined;
  return {
    version,
    metadata,
    connection: JSON.stringify([
      ...versionOf("github"),
      "Personal access token",
      tool,
      personalRoute(tool),
      version ?? null,
      ...(apiVersion === undefined ? [] : [apiVersion]),
    ]),
  };
}

export async function settingsVersion(userId: string) {
  const { connected, versionOf } = await versionParts(userId);
  return {
    version: JSON.stringify([versionOf("github"), versionOf("uptime-kuma")]),
    githubConnectedAt: connected.get("github"),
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
  if (service === "github" && tool && personalRoute(tool))
    return (await githubPersonalVersion(userId, tool, apiVersion)).connection;
  if (tool === "connectors_update_settings")
    return (await settingsVersion(userId)).version;
  const { versionOf } = await versionParts(userId);
  const source =
    service === "specs" || service === "rules"
      ? "github"
      : service === "tasks" &&
          tool &&
          (TASK_COMMENT_TOOLS.includes(tool) || TASK_EDITS.includes(tool))
        ? "linear"
        : service;
  return JSON.stringify([
    ...versionOf(source),
    ...(apiVersion === undefined ? [] : [apiVersion]),
  ]);
}
