import { z } from "zod";
import type { T3CodeClient } from "../client";

const machineSchema = z.object({
  label: z.string(),
  serverVersion: z.string(),
});

/** Where this T3 Code runs. It never says who the user is there. */
export async function readMachine(client: T3CodeClient) {
  const { label, serverVersion } = await client.look(
    "t3_environment_read",
    {},
    machineSchema,
  );
  return { name: label, version: serverVersion };
}
