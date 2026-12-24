import { z } from "zod";
import { type BeszelClient, quote } from "../client";
import { optionalNumber, optionalText } from "./fields";
import { findExact } from "./find";
import { findSystem } from "./systems";

export const MAX_CONTAINERS = 500;

/** Docker's health, which the hub stores as an index into this list. */
const HEALTHS = ["none", "starting", "healthy", "unhealthy"] as const;

const containerSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    system: optionalText,
    image: optionalText,
    status: optionalText,
    health: optionalNumber,
    cpu: optionalNumber,
    memory: optionalNumber,
    net: optionalNumber,
    ports: optionalText,
    updated: optionalNumber,
  })
  .transform((container) => ({
    id: container.id,
    name: container.name,
    systemId: container.system,
    image: container.image,
    status: container.status,
    health: HEALTHS[container.health ?? -1] ?? null,
    cpuPct: container.cpu,
    memoryMb: container.memory,
    netBytesPerSec: container.net,
    ports: container.ports,
    updatedAt: container.updated
      ? new Date(container.updated).toISOString()
      : null,
  }));

function containersOf(client: BeszelClient, systemId: string, limit: number) {
  return client.list("containers", containerSchema, {
    limit,
    filter: `system=${quote(systemId)}`,
    sort: "name",
  });
}

export async function listContainers(
  client: BeszelClient,
  systemRef: string,
  limit: number,
) {
  const { id, name } = await findSystem(client, systemRef);
  return {
    system: { id, name },
    containers: await containersOf(client, id, limit),
  };
}

export async function getContainer(
  client: BeszelClient,
  systemRef: string,
  containerRef: string,
) {
  const system = await findSystem(client, systemRef);
  const containers = await containersOf(client, system.id, MAX_CONTAINERS);
  return findExact("container", containers, containerRef);
}

const logsSchema = z.object({ logs: z.string() });

/** Colors and the like, which a terminal would show. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: that's how they start.
const ESCAPES = /\u001b\[[0-9;?]*[A-Za-z]/g;

export async function getContainerLogs(
  client: BeszelClient,
  input: { system: string; container: string; lines: number },
) {
  const system = await findSystem(client, input.system);
  const containers = await containersOf(client, system.id, MAX_CONTAINERS);
  const container = findExact("container", containers, input.container);
  const { logs } = await client.read(
    "/api/beszel/containers/logs",
    { system: system.id, container: container.id },
    logsSchema,
  );
  const lines = logs.replace(ESCAPES, "").trimEnd().split("\n");
  return {
    system: system.name,
    container: container.name,
    logs: lines.slice(-input.lines).join("\n"),
    /** The hub itself only has the newest ones. */
    truncated: lines.length > input.lines,
  };
}
