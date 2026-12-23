import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { getDiskHealth } from "../operations/disk-health";
import { system } from "./inputs";

export const getDiskHealthTool = defineBeszelTool({
  name: "beszel_get_disk_health",
  description:
    "Get the health of a machine's disks as they report it themselves (SMART): state, temperature, hours and each attribute.",
  effect: "read",
  input: z.strictObject({ system }),
  run: ({ system }, client) => getDiskHealth(client, system),
});
