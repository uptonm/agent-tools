import { catalog } from "@agent-tools/catalog";
import type { ToolResult } from "@agent-tools/internal";
import type { Caller } from "./auth/caller";
import { recordCall } from "./db/activity";
import type { Via } from "./db/schema";

const isPlain = (value: unknown) => Object(value) !== value;

/** That something was there, and not what. */
const hide = (value: unknown) =>
  typeof value === "string" ? `(${value.length} characters)` : "(hidden)";

/**
 * Private text, files and long text don't belong in the log. Neither does what
 * the tool never asked for: private text under a misspelled name, or as an
 * object instead of text, would look like anything else.
 */
function forLog(name: string, input: unknown): unknown {
  if (input === undefined || input === null) return null;
  if (isPlain(input) || Array.isArray(input)) return hide(input);
  const tool = catalog.find((candidate) => candidate.name === name);
  const known = Object.keys(tool?.inputSchema.properties ?? {});
  const entries = Object.entries(input).map(([key, value]) => {
    const isPrivate = tool?.privateInputs?.includes(key);
    if (isPrivate || !known.includes(key) || !isPlain(value)) {
      return [key, hide(value)];
    }
    return typeof value === "string" && value.length > 1_000
      ? [key, `${value.slice(0, 100)}... ${hide(value)}`]
      : [key, value];
  });
  return Object.fromEntries(entries);
}

/** Far longer than any tool's name. A caller can send anything. */
const MOST_NAME_CHARACTERS = 100;

/** Runs one call and logs it. `run` may name the approval that it's about. */
export async function logged(
  caller: Caller,
  via: Via,
  name: string,
  input: unknown,
  run: () => Promise<{ result: ToolResult; approvalId?: string | undefined }>,
): Promise<ToolResult> {
  const startedAt = performance.now();
  const { result, approvalId } = await run();
  await recordCall({
    userId: caller.userId,
    machineId: caller.kind === "machine" ? caller.machineId : null,
    agentId: caller.kind === "agent" ? caller.agentId : null,
    via,
    tool: name.slice(0, MOST_NAME_CHARACTERS),
    input: forLog(name, input),
    errorCode: result.ok ? null : result.error.code,
    errorMessage: result.ok ? null : result.error.message,
    durationMs: Math.round(performance.now() - startedAt),
    approvalId,
  });
  return result;
}
