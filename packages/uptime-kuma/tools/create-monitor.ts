import { z } from "zod";
import { defineKumaChange } from "../kuma-tool";
import { MONITOR_TYPES, planNewMonitor } from "../operations/change-monitors";
import { address, interval, monitorName, retries, text } from "./inputs";

export const createMonitorTool = defineKumaChange({
  name: "uptime-kuma_create_monitor",
  description:
    "Have Uptime Kuma check something: a web page, a text on one, a ping, or a port. It uses the notifications that are on by default. Needs confirm: true.",
  effect: "write",
  careful: "Calls any address",
  input: z.strictObject({
    name: monitorName,
    type: z
      .enum(MONITOR_TYPES)
      .describe(
        "http for a web page, keyword for a text on one, ping, or port.",
      ),
    address: address.describe(
      "A link for http and keyword, and a host name or IP address for ping and port.",
    ),
    port: z.int().min(1).max(65535).optional().describe("Only for a port."),
    keyword: text()
      .max(500)
      .optional()
      .describe("Only for a keyword: the text that has to be on the page."),
    interval: interval.default(60),
    retries: retries.default(0),
  }),
  action: ({ name, type, address, port }) =>
    `have Uptime Kuma check ${address}${port ? `:${port}` : ""} (${type}), as ${name}`,
  plan: planNewMonitor,
});
