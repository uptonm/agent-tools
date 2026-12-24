import { z } from "zod";

/** Our names for a deployment's state, and Vercel's behind each. */
const VERCEL_STATES = {
  queued: ["QUEUED"],
  building: ["BUILDING", "INITIALIZING"],
  ready: ["READY"],
  error: ["ERROR"],
  canceled: ["CANCELED"],
  blocked: ["BLOCKED"],
} as const;

export const deploymentStateSchema = z.enum([
  "queued",
  "building",
  "ready",
  "error",
  "canceled",
  "blocked",
]);
export type DeploymentState = z.output<typeof deploymentStateSchema>;

export const stateFilter = (state: DeploymentState) =>
  VERCEL_STATES[state].join(",");

/** Reads Vercel's name for a state. One added since is `unknown`. */
export const readyStateSchema = z
  .string()
  .optional()
  .transform(
    (raw) =>
      deploymentStateSchema.options.find((state) =>
        VERCEL_STATES[state].some((name) => name === raw),
      ) ?? "unknown",
  );
