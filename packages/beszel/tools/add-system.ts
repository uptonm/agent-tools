import { planned } from "@agent-tools/internal";
import { z } from "zod";
import { definePreviewedTool } from "../beszel-tool";
import { planNewSystem } from "../operations/change-systems";
import { systemName, text } from "./inputs";

export const addSystemTool = definePreviewedTool({
  name: "beszel_add_system",
  description:
    "Have Beszel watch another machine. Beszel's agent has to run on it. Needs confirm: true.",
  effect: "write",
  careful: "Changes who gets in",
  input: z.strictObject({
    name: systemName,
    host: text()
      .regex(/^[A-Za-z0-9.:_-]+$/, "Must be an IP address or a host name.")
      .describe("The machine's IP address or host name."),
    port: z
      .int()
      .min(1)
      .max(65535)
      .default(45876)
      .describe("The port of its agent."),
  }),
  action: ({ name, host, port }) =>
    `add ${name} at ${host}, port ${port}, to Beszel`,
  ...planned(planNewSystem),
});
