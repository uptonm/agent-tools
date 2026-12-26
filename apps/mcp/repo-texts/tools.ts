import { defineTool, type Tool } from "@agent-tools/internal";
import { z } from "zod";
import { getSpec, listSpecs, searchSpecs } from "./for-agents";

const STATUS =
  "status says whether the repo still has what they approved: approved, changed (somebody changed the file since then), or deleted (the file is gone). What they approved counts until they accept that.";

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

const run = z
  .uuid()
  .optional()
  .describe("Only for a worker of the queue: the ID of its run.");

const listSpecsTool = defineTool({
  name: "specs_list_specs",
  description: `List the specs that the owner approved. A spec is a Markdown file in docs/specs of one of their repos that says what should be true of that system. ${STATUS} note says how many new ones wait for them.`,
  effect: "read",
  input: z.strictObject({ repo, limit: limitOf(100, 500), run }),
  run: ({ repo, limit }, { userId }) => listSpecs(userId, { repo, limit }),
});

const getSpecTool = defineTool({
  name: "specs_get_spec",
  description: `Read one spec. Build by approvedText: that's what the owner approved last. When your checkout has something else, don't build by that. ${STATUS}`,
  effect: "read",
  input: z.strictObject({
    run,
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
  description: `Search the specs that the owner approved, through all of what they approved. Finds the sections that have all of the words. ${STATUS} Read a spec with specs_get_spec before you build by it.`,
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

/** They only look, and only at what the owner approved. */
export const specTools: readonly Tool[] = [
  listSpecsTool,
  getSpecTool,
  searchSpecsTool,
];
