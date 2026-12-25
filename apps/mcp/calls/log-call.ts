import { randomUUID } from "node:crypto";
import type { ToolResult } from "@agent-tools/internal";
import type { Caller } from "../auth/caller";
import { recordCall, recordStart } from "../db/activity";
import type { Via } from "../db/schema/activity";
import { note } from "../server/note";
import { toolboxes } from "../toolboxes";

/** Every tool that this version has, of a connector or of Agent Tools itself. */
const catalog = () => toolboxes.flatMap(({ tools }) => tools);

export const listedTool = (name: string) =>
  catalog().find((tool) => tool.name === name);

const isPlain = (value: unknown) => Object(value) !== value;

/** That something was there, and not what. */
const hide = (value: unknown) =>
  typeof value === "string"
    ? `(${value.length} ${value.length === 1 ? "character" : "characters"})`
    : "(hidden)";

/**
 * Private text, secrets, files and long text don't belong in the log. Neither does what
 * the tool never asked for: private text under a misspelled name, or as an
 * object instead of text, would look like anything else.
 */
function forLog(name: string, input: unknown): unknown {
  if (input === undefined || input === null) return null;
  if (isPlain(input) || Array.isArray(input)) return hide(input);
  const tool = listedTool(name);
  const known = Object.keys(tool?.inputSchema.properties ?? {});
  const entries = Object.entries(input).map(([key, value]) => {
    const isPrivate =
      tool?.privateInputs?.includes(key) || tool?.secretInputs?.includes(key);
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

/** Postgres refuses this character in a text. */
const storable = (text: string) => text.replaceAll("\0", "\uFFFD");

/** For the server's log. A name that isn't a tool's could be anything. */
export const knownName = (name: string): string =>
  catalog().some((tool) => tool.name === name) ? name : "an unknown tool";

/** How long a change waits for its start to be logged, before it runs anyway. */
const PATIENCE_AT_START_MS = 2_000;

/** Whether a call may change something. An agent's may still have to wait for its owner. */
const isChange = (name: string, input: unknown): boolean =>
  catalog().some((tool) => tool.name === name && tool.effect !== "read") &&
  (Object(input) as { confirm?: unknown }).confirm === true;

/**
 * Runs one call and logs it, a change also before it runs. `run` may name the approval that it's about. What
 * came of the call is returned even when it can't be logged.
 */
export async function logged(
  caller: Caller,
  via: Via,
  name: string,
  input: unknown,
  run: () => Promise<{ result: ToolResult; approvalId?: string | undefined }>,
): Promise<ToolResult> {
  const call = {
    id: randomUUID(),
    userId: caller.userId,
    machineId: caller.kind === "machine" ? caller.machineId : null,
    agentId: caller.kind === "agent" ? caller.agentId : null,
    via,
    tool: storable(name.slice(0, MOST_NAME_CHARACTERS)),
    input: forLog(name, input),
  };
  if (isChange(name, input)) {
    await note(
      `the start of ${name} in the activity log`,
      () => recordStart(call),
      { patienceMs: PATIENCE_AT_START_MS },
    );
  }
  const startedAt = performance.now();
  const { result, approvalId } = await run();
  const durationMs = Math.round(performance.now() - startedAt);
  const what = `${knownName(name)} (${result.ok ? "ok" : result.error.code})`;
  await note(`${what} in the activity log`, async () =>
    recordCall({
      ...call,
      errorCode: result.ok ? null : result.error.code,
      errorMessage: result.ok ? null : storable(result.error.message),
      durationMs,
      approvalId,
    }),
  );
  return result;
}
