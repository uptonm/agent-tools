import { z } from "zod";
import type { HomeBoxAsk } from "./home-box";

export const daemonCapabilities = z
  .array(z.enum(["queue-worker", "home-services", "usage", "host-operations"]))
  .max(4)
  .refine((values) => new Set(values).size === values.length);
export type Capability = z.output<typeof daemonCapabilities>[number];

export const heartbeat = z.strictObject({
  capabilities: daemonCapabilities,
  code: z.string().min(1).max(128),
  release: z.int().positive().nullable(),
});
export type Heartbeat = z.output<typeof heartbeat>;

/** The sender and receiver derive this independently. Host operations have no wire form. */
export function needs(ask: HomeBoxAsk): Capability | undefined {
  if (ask.kind === "hello") return undefined;
  if (ask.kind === "relay") return "queue-worker";
  if (
    ask.kind === "t3-usage-history" ||
    (ask.service === "t3-code" &&
      (ask.kind === "check" ||
        (ask.kind === "call" && ask.tool === "t3_usage_limits")))
  )
    return "usage";
  return "home-services";
}
