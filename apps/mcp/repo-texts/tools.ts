import { defineTool, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import { getSpec, listSpecs, searchSpecs } from "./for-agents";

const STATUS =
  "status says whether the owner approved what the repo has now: approved, changed (somebody changed it since they approved it), new (they never did), or deleted (the file is gone, and they haven't accepted that).";

const repo = z
  .string()
  .trim()
  .regex(/^[\w.-]+\/[\w.-]+$/, "Must be a repo as owner/name.")
  .optional()
  .describe("Only the specs of this repo, as owner/name. Defaults to all.");

const limitOf = (usual: number, most: number) =>
  z
    .int()
    .min(1)
    .max(most)
    .default(usual)
    .describe("How many specs to return at most.");

const listSpecsTool = defineTool({
  name: "specs_list_specs",
  description: `List the specs in the owner's repos, those that they haven't approved first. A spec is a Markdown file in docs/specs that says what should be true of that system. ${STATUS}`,
  effect: "read",
  input: z.strictObject({ repo, limit: limitOf(100, 500) }),
  run: (input, { userId }) => listSpecs(userId, input),
});

const getSpecTool = defineTool({
  name: "specs_get_spec",
  description:
    "Read one spec. Build by approvedText: that's what the owner approved last. repoText is only there when the repo has something else by now. The owner hasn't approved that, so don't build by it, also when it's what your checkout has. A new spec has only repoText. A deleted one has only approvedText, which counts until the owner accepts that it's gone.",
  effect: "read",
  input: z.strictObject({
    spec: z
      .string()
      .trim()
      .min(1)
      .max(1_100)
      .describe(
        "The spec, such as 1234/docs/specs/backups.md, from specs_list_specs or specs_search_specs.",
      ),
  }),
  run: ({ spec }, { userId }) => getSpec(userId, spec),
});

const searchSpecsTool = defineTool({
  name: "specs_search_specs",
  description: `Search the specs in the owner's repos, through the whole text as the repo has it now. Finds the sections that have all of the words. ${STATUS} Read a spec with specs_get_spec before you build by it.`,
  effect: "read",
  input: z.strictObject({
    query: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe("One or more words. Capitals don't matter."),
    repo,
    limit: limitOf(20, 100),
  }),
  run: (input, { userId }) => searchSpecs(userId, input),
});

/** They only look. What they say about approval is all that an agent hears of it. */
export const specTools: readonly Tool[] = [
  listSpecsTool,
  getSpecTool,
  searchSpecsTool,
];
