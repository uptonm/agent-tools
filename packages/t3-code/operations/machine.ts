import { z } from "zod";
import type { T3CodeClient } from "../client";
import { nameSchema } from "../shown";

const machineSchema = z.object({
  environmentId: z.string().min(1),
  label: nameSchema,
  serverVersion: nameSchema,
});

/** Where this T3 Code runs. It never says who the user is there. Its ID stays the same, and is part of each thread's address. */
export async function readMachine(client: T3CodeClient) {
  const { environmentId, label, serverVersion } = await client.look(
    "t3_environment_read",
    {},
    machineSchema,
  );
  return { id: environmentId, name: label, version: serverVersion };
}
