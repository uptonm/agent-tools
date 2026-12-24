/** One call for one tool, with part of what it must return. */
export interface ToolCase {
  tool: string;
  input?: Record<string, string | number | boolean>;
  output: object;
  /** What the service must have been told, for a tool that changes something. */
  change?: { method?: string; path: string; body?: unknown };
}

/** The inputs by tool, as `HOME_LAB_CASES` takes them. */
export const callsOf = (cases: readonly ToolCase[]) =>
  Object.fromEntries(cases.map(({ tool, input = {} }) => [tool, input]));
