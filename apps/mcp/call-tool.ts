import { catalog, connectors } from "@agent-tools/catalog";
import { ToolError, type ToolResult } from "@agent-tools/internal";
import { attempt } from "./attempt";
import { recordCall } from "./db/activity";
import { neonKeyStore } from "./db/key-store";
import { callOnHomeBox } from "./home-box/call";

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
    return tool.run(input, { userId, keys: neonKeyStore });
  });
}

/** Private text, files and long text don't belong in the log. */
function forLog(name: string, input: unknown): unknown {
  const tool = catalog.find((candidate) => candidate.name === name);
  return JSON.parse(
    JSON.stringify(input ?? null, (key, value) => {
      if (typeof value !== "string") return value;
      const length = `(${value.length} characters)`;
      if (tool?.privateInputs?.includes(key)) return length;
      return value.length > 1_000
        ? `${value.slice(0, 100)}... ${length}`
        : value;
    }),
  );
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
