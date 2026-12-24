/**
 * How an agent gets to its tools. `all` lists every one. `search` lists two:
 * one that finds the others, and one that calls them. `auto` goes by how many
 * there are.
 */
export type ToolList = "auto" | "all" | "search";

/**
 * With more tools than this, `auto` means `search`. Claude picks the wrong one
 * more often beyond 30 to 50, and Muse takes no more than 200.
 */
export const MANY_TOOLS = 50;
