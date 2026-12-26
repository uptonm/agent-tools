import { createHmac, randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { ToolError } from "@agent-tools/internal";
import { git, gt, repoConfigPath } from "../client";

// Binds complete rewritten URLs within this invocation without revealing credentials.
const fingerprintKey = randomBytes(32);
const part = /^[a-z\d_.-]+$/i;
const remoteName = /^[a-z\d_.-]+(?:\/[a-z\d_.-]+)*$/i;

function safePushLabel(address: string) {
  const scp = address.includes("://")
    ? null
    : /^(?:[^@/:]+@)?([a-z\d.-]+):([\w./-]+)$/i.exec(address);
  let host: string;
  let path: string;
  if (scp?.[1] && scp[2]) {
    host = scp[1];
    path = scp[2];
  } else {
    try {
      const url = new URL(address);
      host = url.host;
      path = url.pathname;
    } catch {
      return "local or custom Git destination";
    }
  }
  if (!host) return "local or custom Git destination";
  const parts = path
    .replace(/^\//, "")
    .replace(/\.git$/, "")
    .split("/");
  return parts.length === 2 && parts.every((each) => part.test(each))
    ? `${host}/${parts.join("/")}`
    : host;
}

function unavailable() {
  // Git or Graphite errors may include an unredacted address.
  return new ToolError(
    "invalid_input",
    "The effective Graphite repository and Git push destinations could not be verified.",
  );
}

/** Use Graphite's resolved values, including the repo owner and name overrides. */
export async function repositoryIdentity() {
  try {
    const [remote, owner, name] = await Promise.all(
      ["remote", "owner", "name"].map(async (key) =>
        (await gt(["repo", key])).stdout.trim(),
      ),
    );
    if (
      !remote ||
      !owner ||
      !name ||
      !remoteName.test(remote) ||
      !part.test(owner) ||
      !part.test(name)
    ) {
      throw new Error("Graphite returned an unreadable destination.");
    }
    return { remote, owner, name };
  } catch {
    throw unavailable();
  }
}

export async function repositoryConfig(): Promise<Record<string, unknown>> {
  try {
    const config: unknown = JSON.parse(
      await readFile(await repoConfigPath(), "utf8"),
    );
    if (!config || typeof config !== "object" || Array.isArray(config))
      throw unavailable();
    return config as Record<string, unknown>;
  } catch {
    throw unavailable();
  }
}

export async function repositoryDestination(
  { remote, owner, name }: Awaited<ReturnType<typeof repositoryIdentity>>,
  config: Record<string, unknown>,
) {
  try {
    // get-url applies Git's insteadOf and pushInsteadOf rules and includes every push URL.
    const [fetch, push] = await Promise.all([
      git(["remote", "get-url", "--all", "--", remote]),
      git(["remote", "get-url", "--push", "--all", "--", remote]),
    ]);
    const destinations = push.split(/\r?\n/).filter(Boolean).map(safePushLabel);
    if (!destinations.length || !fetch)
      throw new Error("Git returned no destination.");
    // Graphite can refresh these caches during read-only commands.
    const settings = { ...config };
    delete settings.lastFetchedPRInfoMs;
    delete settings.lastSuccessfullyFetchedPRInfoMs;
    delete settings.lastFetchedFeatureFlagsInMs;
    return {
      label: `Repository: ${owner}/${name}, remote ${remote} (${destinations.join(", ")})`,
      fingerprint: createHmac("sha256", fingerprintKey)
        .update(JSON.stringify([remote, owner, name, fetch, push, settings]))
        .digest("hex"),
    };
  } catch {
    throw unavailable();
  }
}

export function destinationLines(
  destination: Awaited<ReturnType<typeof repositoryDestination>>,
) {
  return [
    destination.label,
    `Destination fingerprint: ${destination.fingerprint}`,
  ];
}
