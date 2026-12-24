import { z } from "zod";
import { INTERVALS } from "../operations/history";

/** Inputs that several tools share, so they read the same everywhere. */

const text = () => z.string().trim().min(1);

export const system = text().describe(
  "The system's id or exact name, in any case. Refused when several match.",
);

export const container = text().describe(
  "The container's exact name, in any case. Refused when several match.",
);

export const history = {
  since: text()
    .default("60m")
    .describe("How far back: 30m, 6h, 2d, or an ISO 8601 time."),
  max: z
    .int()
    .min(1)
    .max(500)
    .default(120)
    .describe("How many samples at most. The newest win."),
};

export const interval = z
  .enum(INTERVALS)
  .optional()
  .describe(
    "How far apart the samples are. Picked to fit the time span without one.",
  );
