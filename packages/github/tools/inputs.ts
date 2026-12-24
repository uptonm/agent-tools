import { z } from "zod";
import { isBranchName } from "../refs";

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

export const issue = text().describe(
  "The issue: 42, #42 or its URL. A URL says which repo by itself.",
);

export const item = text().describe(
  "The issue or pull request: 42, #42 or its URL. A URL says which repo by itself.",
);

/** Several names in one text, because inputs are flat. */
export const names = () =>
  z.string().transform((value) => [
    ...new Set(
      value
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean),
    ),
  ]);

export const branch = () =>
  text().refine(isBranchName, "Must be the name of a branch.");

/** For what somebody writes on GitHub. The activity log keeps only its length. */
export const markdown = () => text().max(60_000);

/** For updates. `refs` are the inputs that say what to update. */
export const hasChanges =
  (...refs: string[]) =>
  (input: Record<string, unknown>): boolean =>
    Object.entries(input).some(
      ([key, value]) => !refs.includes(key) && value !== undefined,
    );

/** For `action`, which looks nothing up. The preview then says which repo that is. */
export const inRepo = (repo: string | undefined) =>
  repo ? `in ${repo}` : "in the default repo";

export const itemIn = (item: string, repo: string | undefined) =>
  item.startsWith("https:")
    ? item
    : `#${item.replace("#", "")} ${inRepo(repo)}`;

export const run = z
  .int()
  .positive()
  .describe("The run's id, from github_list_runs.");
