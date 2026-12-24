/**
 * How an agent writes what a task needs, for a tool's input. In a file that
 * imports nothing: the tools read it while they load, and `needs.ts` imports
 * the list of all tools.
 */
export const HOW_TO_WRITE_NEEDS =
  'With commas in between: "writes:github, reads:vercel" for a whole column, or a tool\'s name such as "github_merge_pr".';
