import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { tailErrorLog } from "../operations/error-log";

export const getErrorLogTool = defineAssistantTool({
  name: "assistant_get_error_log",
  description: "Get the last lines of Home Assistant's own log.",
  effect: "read",
  alwaysAsks: true,
  input: z.strictObject({
    lines: z
      .int()
      .min(1)
      .max(5_000)
      .default(200)
      .describe("How many lines, from the end."),
  }),
  action: ({ lines }) =>
    `read the last ${lines} lines of Home Assistant's own log`,
  run: ({ lines }, client) => tailErrorLog(client, lines),
});
