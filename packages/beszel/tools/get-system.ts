import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { getSystem } from "../operations/systems";
import { system } from "./inputs";

export const getSystemTool = defineBeszelTool({
  name: "beszel_get_system",
  description:
    "Get one machine Beszel watches, with its latest sample: processor, memory, disks, network, temperatures and more.",
  effect: "read",
  input: z.strictObject({ system }),
  run: async ({ system }, client) => ({
    system: await getSystem(client, system),
  }),
});
