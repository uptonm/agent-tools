import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { listContainers, MAX_CONTAINERS } from "../operations/containers";
import { system } from "./inputs";

export const listContainersTool = defineBeszelTool({
  name: "beszel_list_containers",
  description:
    "List the containers on a machine Beszel watches, with their status, health and load.",
  effect: "read",
  input: z.strictObject({
    system,
    limit: z
      .int()
      .min(1)
      .max(MAX_CONTAINERS)
      .default(200)
      .describe("How many to return at most."),
  }),
  run: ({ system, limit }, client) => listContainers(client, system, limit),
});
