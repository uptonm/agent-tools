import { z } from "zod";
import { defineBeszelTool } from "../beszel-tool";
import { getContainer } from "../operations/containers";
import { system } from "./inputs";

export const getContainerTool = defineBeszelTool({
  name: "beszel_get_container",
  description: "Get one container on a machine Beszel watches.",
  effect: "read",
  input: z.strictObject({
    system,
    container: z
      .string()
      .trim()
      .min(1)
      .describe(
        "The container's id or exact name, in any case. Refused when several match.",
      ),
  }),
  run: async ({ system, container }, client) => ({
    container: await getContainer(client, system, container),
  }),
});
