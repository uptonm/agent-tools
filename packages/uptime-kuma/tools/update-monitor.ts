import { z } from "zod";
import { defineKumaChange } from "../kuma-tool";
import { planMonitorChange } from "../operations/change-monitors";
import { address, interval, monitor, monitorName, retries } from "./inputs";

export const updateMonitorTool = defineKumaChange({
  name: "uptime-kuma_update_monitor",
  description:
    "Change the name, address, interval or retries of an Uptime Kuma monitor. The rest stays. Needs confirm: true.",
  effect: "destructive",
  careful: "Calls any address",
  input: z
    .strictObject({
      monitor,
      name: monitorName.optional(),
      address: address
        .optional()
        .describe(
          "The new link, or for ping and port the new host name or IP address.",
        ),
      interval: interval.optional(),
      retries: retries.optional(),
    })
    .refine(
      ({ monitor: _monitor, ...changes }) =>
        Object.values(changes).some((value) => value !== undefined),
      "Nothing to change. Send at least one field.",
    ),
  action: ({ monitor }) => `change the monitor ${monitor}`,
  plan: planMonitorChange,
});
