import { defineTool, type Tool, type ToolContext } from "@agent-tools/internal";
import { z } from "zod";
import type { Who } from "../suggestions/suggestions";
import { getSpec, listSpecs, searchSpecs } from "./for-agents";
import { readSuggestion, suggestChange } from "./suggest";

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

const listSpecsTool = defineTool({
  name: "specs_list_specs",
  description: `List the specs that the owner approved. A spec is a Markdown file in docs/specs of one of their repos that says what should be true of that system. ${STATUS} note says how many new ones wait for them.`,
  effect: "read",
  input: z.strictObject({ repo, limit: limitOf(100, 500) }),
  run: (input, { userId }) => listSpecs(userId, input),
});

const getSpecTool = defineTool({
  name: "specs_get_spec",
  description: `Read one spec. Build by approvedText: that's what the owner approved last. When your checkout has something else, don't build by that. ${STATUS}`,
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

/** A part's tools always get who calls them. */
function whoCalls({ userId, calledBy }: ToolContext): Who {
  if (!calledBy) throw new Error("Specs has to know who calls.");
  return { userId, ...calledBy };
}

/** For an agent that has it on Ask or on Allow. The same tool either way: only `setting` is different. */
const suggestTool = (setting: "ask" | "allow") =>
  defineTool({
    name: "specs_suggest_change",
    title: "Change a spec",
    description:
      "Suggest a change to one paragraph of a spec, or a new spec. The owner decides about it, and that can take as long as they like. If they've set this tool to Allow for you, it's saved without asking, but only when the repo has exactly what they approved. The answer says what came of it, and specs_get_suggestion says it later. Needs confirm: true.",
    effect: "write",
    careful: "On Allow, approves itself",
    input: z.strictObject({
      spec: z
        .string()
        .trim()
        .min(1)
        .max(1_100)
        .describe(
          "The spec, such as 1234/docs/specs/backups.md, from specs_list_specs or specs_search_specs. For a new one, its repo and path: owner/name/docs/specs/backups.md.",
        ),
      before: z
        .string()
        .min(1)
        .optional()
        .describe(
          "The paragraph that goes, exactly as approvedText has it: one paragraph, one heading, one point of a list or one row of a table. Left out only for a new spec.",
        ),
      after: z
        .string()
        .describe(
          "What comes in its place, in Markdown: one paragraph or more. To add something, repeat the paragraph and write the new text above or below it. Empty to take the paragraph out. For a new spec, all of it.",
        ),
      section: z
        .string()
        .trim()
        .min(1)
        .optional()
        .describe(
          "Only for a paragraph that's in the spec more than once: what a link to its section ends with on GitHub, such as weekly-copy for the heading Weekly copy.",
        ),
      why: z
        .string()
        .trim()
        .min(1)
        .describe("Why, in a few sentences. The owner reads it."),
    }),
    // They're in Approvals or on the page of the spec, and nowhere else.
    privateInputs: ["before", "after", "why"],
    action: ({ spec, before }) =>
      before === undefined
        ? `suggest the new spec ${spec}`
        : `suggest a change to the spec ${spec}`,
    run: (input, context) => suggestChange(whoCalls(context), setting, input),
  });

/** For `toolboxes.ts`: this one handles Ask itself. */
export const suggestToolOn = {
  ask: suggestTool("ask"),
  allow: suggestTool("allow"),
} as const;

const getSuggestionTool = defineTool({
  name: "specs_get_suggestion",
  description:
    "Say what came of a change that you suggested with specs_suggest_change: whether it still waits for the owner, stands in line, is in the spec, waits in a pull request, or was refused, and what the owner wrote about it.",
  effect: "read",
  input: z.strictObject({
    suggestion: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe("Its ID, from specs_suggest_change."),
  }),
  run: ({ suggestion }, context) =>
    readSuggestion(whoCalls(context), suggestion),
});

/** The first ones only look, and only at what the owner approved. */
export const specTools: readonly Tool[] = [
  listSpecsTool,
  getSpecTool,
  searchSpecsTool,
  getSuggestionTool,
  suggestToolOn.ask,
];
