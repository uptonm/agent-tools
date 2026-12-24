import { z } from "zod";
import { isBranchName } from "../refs";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

/** A name for something new. On one line, so that it can't pass for more of what the owner is shown. */
export const newName = () =>
  text()
    .max(256)
    .regex(/^[^\p{Cc}\u2028\u2029]+$/u, "Must be on one line.");

export const repo = text()
  .optional()
  .describe(
    "The repo, as owner/name: github_list_repos shows them. Defaults to the default repo on the Connectors page, if there is one.",
  );

export const pr = text().describe(
  "The pull request: 42, #42 or its URL. A URL says which repo by itself.",
);

export const limitOf = (byDefault: number, max = 100) =>
  z
    .int()
    .min(1)
    .max(max)
    .default(byDefault)
    .describe("How many to return at most.");

export const limit = limitOf(30);

/** For lists that start with the newest page. */
export const before = text()
  .optional()
  .describe("The `before` of an earlier answer, for the ones before those.");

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

export const ref = text()
  .optional()
  .describe(
    "The branch, tag or commit. Defaults to the repo's default branch.",
  );

export const filePath = () =>
  text()
    .max(500)
    .refine(
      (path) =>
        !/^\/|\/$|\/\/|(^|\/)\.{1,2}(\/|$)|(^|\/)\.git(\/|$)/i.test(path),
      "Must be a path in the repo, such as docs/setup.md.",
    );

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
