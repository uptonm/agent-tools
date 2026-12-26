import { z } from "zod";
import type { T3CodeClient } from "../client";
import { type Level, levelSchema } from "../levels";
import { nameSchema } from "../shown";

const machineSchema = z.object({
  environmentId: z.string().min(1),
  label: nameSchema,
  serverVersion: nameSchema,
  platform: z.object({ os: z.string() }).optional(),
});

const linksSchema = z.object({
  links: z.array(
    z.object({
      environmentId: z.string().min(1),
      label: nameSchema,
      status: z.string(),
      access: z.string(),
    }),
  ),
});

export interface WorkerMachine {
  readonly id: string;
  readonly name: string;
  /** Absent on a link listing, which does not probe the destination. */
  readonly system?: string;
}

export interface LinkedMachine extends WorkerMachine {
  readonly reachable: boolean;
  readonly launchLevel: Level | undefined;
  readonly canLaunchWhenReachable: boolean;
}

/** Offline links stay visible. They take starts only when they can write. */
export async function linkedMachines(
  client: T3CodeClient,
): Promise<LinkedMachine[]> {
  const { links } = await client.look("t3_environment_links", {}, linksSchema);
  return links.map(({ environmentId, label, status, access }) => {
    const level = levelSchema.safeParse(access).data;
    return {
      id: environmentId,
      name: label,
      reachable: status === "reachable",
      launchLevel: status === "reachable" ? level : undefined,
      canLaunchWhenReachable: level !== undefined,
    };
  });
}

/** Where this T3 Code runs. It never says who the user is there. Its ID stays the same, and is part of each thread's address. */
export async function readMachine(client: T3CodeClient) {
  const { environmentId, label, serverVersion, platform } = await client.look(
    "t3_environment_read",
    {},
    machineSchema,
  );
  return {
    id: environmentId,
    name: label,
    version: serverVersion,
    system: platform?.os ?? "unknown",
  };
}
