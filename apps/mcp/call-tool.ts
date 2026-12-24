import { catalog, connectors } from "@agent-tools/catalog";
import { ToolError, type ToolResult } from "@agent-tools/internal";
import { attempt } from "./attempt";
import { recordCall } from "./db/activity";
import { callOnHomeBox } from "./home-box/call";
import { toolContext } from "./tool-context";

export interface Caller {
  readonly userId: string;
  readonly machineId: string;
}

function run(
  userId: string,
  name: string,
  input: unknown,
): Promise<ToolResult> {
  return attempt(async () => {
    const connector = connectors.find(({ tools }) =>
      tools.some((tool) => tool.name === name),
    );
    const tool = connector?.tools.find((each) => each.name === name);
    if (!connector || !tool) {
      throw new ToolError("invalid_input", "No such tool.");
    }
    if (connector.runsOn === "home-box") {
      return callOnHomeBox(userId, connector, tool, input);
    }
    return tool.run(input, toolContext(userId, connector));
  });
}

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

/** The one way to run a tool, for the CLI and MCP alike, so every call is logged. */
export async function callTool(
  { userId, machineId }: Caller,
  name: string,
  input: unknown,
): Promise<ToolResult> {
  const startedAt = performance.now();
  const result = await run(userId, name, input);
  await recordCall({
    userId,
    machineId,
    tool: name,
    input: forLog(name, input),
    errorCode: result.ok ? null : result.error.code,
    errorMessage: result.ok ? null : result.error.message,
    durationMs: Math.round(performance.now() - startedAt),
  });
  return result;
}
