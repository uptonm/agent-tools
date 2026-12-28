import { randomUUID } from "node:crypto";
import type { Tool, ToolResult } from "@agent-tools/internal";
import { apiNamed } from "../access/api-catalog";
import { apiServiceOf } from "../access/machine-tools";
import { isStopped } from "../access/may-call";
import { artifactAudit, PROVISION_R2 } from "../artifacts/metadata";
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
function forLog(tool: Tool | undefined, input: unknown): unknown {
  if (input === undefined || input === null) return null;
  if (isPlain(input) || Array.isArray(input)) return hide(input);
  const known = Object.keys(tool?.inputSchema.properties ?? {});
  const entries = Object.entries(input)
    .filter(
      ([key]) =>
        !(tool?.fromApi || tool?.onCallingMachine) || known.includes(key),
    )
    .map(([key, value]) => {
      const isPrivate =
        tool?.privateInputs?.includes(key) || tool?.secretInputs?.includes(key);
      if (isPrivate || !known.includes(key) || !isPlain(value)) {
        return [key, hide(value)];
      }
      const shown =
        tool?.fromApi && tool.inputForApproval
          ? tool.inputForApproval(key, value, input as Record<string, unknown>)
          : value;
      return typeof shown === "string" && shown.length > 1_000
        ? [key, `${shown.slice(0, 100)}... ${hide(shown)}`]
        : [key, shown];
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

/**
 * Runs one call and logs it, a hosted change also before it runs. `run` may name the approval that it's about. What
 * came of the call is returned even when it can't be logged.
 */
export async function logged(
  caller: Caller,
  via: Via,
  name: string,
  input: unknown,
  run: (
    activityId: string,
    dispatchedWith: (mode: string) => void,
  ) => Promise<{
    result: ToolResult;
    approvalId?: string | undefined;
    previewOnly?: boolean;
  }>,
): Promise<ToolResult> {
  const api =
    apiServiceOf(name) && caller.kind === "agent" && !isStopped(caller)
      ? await apiNamed(toolboxes, name)
      : undefined;
  const tool = api?.byName.get(name) ?? listedTool(name);
  const call = {
    id: randomUUID(),
    userId: caller.userId,
    machineId: caller.kind === "machine" ? caller.machineId : null,
    agentId: caller.kind === "agent" ? caller.agentId : null,
    via,
    tool: storable(name.slice(0, MOST_NAME_CHARACTERS)),
    input:
      name === PROVISION_R2
        ? artifactAudit
        : forLog(tool, apiServiceOf(name) && !tool ? undefined : input),
  };
  if (
    tool &&
    !tool.onCallingMachine &&
    tool.effect !== "read" &&
    (Object(input) as { confirm?: unknown }).confirm === true
  ) {
    await note(
      `the start of ${name} in the activity log`,
      () => recordStart(call),
      { patienceMs: PATIENCE_AT_START_MS },
    );
  }
  const startedAt = performance.now();
  const { result, approvalId, previewOnly } = await run(call.id, (mode) => {
    if (tool?.fromApi && api?.toolbox.service === "github")
      call.input = { ...Object(call.input), Authentication: mode };
  });
  // The CLI is only collecting a preview. The approval request gets its own row.
  if (previewOnly && result.ok) return result;
  const durationMs = Math.round(performance.now() - startedAt);
  const what = `${tool?.name ?? knownName(name)} (${result.ok ? "ok" : result.error.code})`;
  await note(`${what} in the activity log`, async () =>
    recordCall({
      ...call,
      errorCode: result.ok ? null : result.error.code,
      errorMessage: result.ok
        ? null
        : storable(
            tool?.fromApi
              ? result.error.message.slice(0, 2000)
              : result.error.message,
          ),
      durationMs,
      approvalId,
    }),
  );
  return result;
}
