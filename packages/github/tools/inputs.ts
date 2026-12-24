import { z } from "zod";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

export const repo = text()
  .optional()
  .describe(
    "The repo, as owner/name. Defaults to the default repo on the Connectors page, if there is one.",
  );

export const pr = text().describe(
  "The pull request: 42, #42 or its URL. A URL says which repo by itself.",
);

export const limit = z
  .int()
  .min(1)
  .max(100)
  .default(30)
  .describe("How many to return at most.");

/** Goes into a search, so nothing but a login may get through. */
export const username = () =>
  text()
    .regex(
      /^(app\/)?[\w-]+(\[bot\])?$/,
      'Must be a GitHub username. The App isn\'t a person, so "@me" means nothing to it.',
    )
    .describe("A GitHub username, or app/name for a bot.");
