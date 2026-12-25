import type { Tool } from "@agent-tools/internal";

/**
 * What a call was made with, for whoever looks at it later: the Activity page
 * and its tool alike. Which one was read says little, and which one was
 * changed says it all, so a read has nothing here. What was private, secret or
 * too long is only a length already in the log: see `calls/log-call.ts`.
 */
export function shownInput(
  tool: Pick<Tool, "effect"> | undefined,
  input: unknown,
): Record<string, unknown> {
  if (!tool || tool.effect === "read") return {};
  if (typeof input !== "object" || input === null) return {};
  return Object.fromEntries(
    Object.entries(input).filter(([name]) => name !== "confirm"),
  );
}
