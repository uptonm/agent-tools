import { machineTools } from "@agent-tools/catalog/machine";
import {
  type CatalogTool,
  catalogSchema,
  ToolError,
} from "@agent-tools/internal";

/** The tools that run right here, described as the hosted app describes its own. */
export const machineCatalog: CatalogTool[] = catalogSchema.parse({
  tools: machineTools,
}).tools;

/** Runs one without a login. There's no account, and no key to find. */
export async function callMachineTool(
  name: string,
  input: unknown,
): Promise<unknown> {
  const tool = machineTools.find((candidate) => candidate.name === name);
  if (!tool) throw new ToolError("invalid_input", "No such tool.");
  return tool.run(input, { userId: "", keys: { read: async () => ({}) } });
}
