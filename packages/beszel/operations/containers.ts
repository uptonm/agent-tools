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
