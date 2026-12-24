import { z } from "zod";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

export const projectRef = text().describe(
  "The project's name or id (prj_...).",
);

export const deploymentRef = text().describe(
  "The deployment's id (dpl_...) or its address.",
);

export const limit = (byDefault: number, max = 100) =>
  z
    .int()
    .min(1)
    .max(max)
    .default(byDefault)
    .describe("How many to return at most.");
