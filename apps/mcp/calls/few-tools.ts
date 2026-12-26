import { type Tool, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { AnyToolbox } from "../toolboxes";
import { findTools } from "./find-tools";
import { toMcpTool } from "./mcp-tool";

/** The two tools that stand in for all others when there are many. */
export const FIND_TOOLS = "find_tools";
export const CALL_TOOL = "call_tool";

const findInput = z.strictObject({
  query: z
    .string()
    .min(1)
    .describe(
      "What you want to do, such as `list open issues`. Or a service, or a tool's exact name.",
    ),
});

/** Which tool to call, and with what. */
export const callInput = z.strictObject({
  name: z.string().min(1).describe("The tool's name, from find_tools."),
  input: z
    .record(z.string(), z.unknown())
    .default({})
    .describe("What this tool takes, as its inputSchema from find_tools says."),
});

/** Both, as an agent with these tools sees them. `whyNone` is for one without any. */
export function describeFewTools(
  toolboxes: readonly AnyToolbox[],
  whyNone: string,
) {
  const tools = toolboxes.flatMap((toolbox) => toolbox.tools);
  const services = toolboxes.map(({ label, about }) => `${label} (${about})`);
  const effects = tools.map(({ effect }) => effect);
  return [
    {
      name: FIND_TOOLS,
      description: `Find the right tool before you call it with call_tool. ${tools.length === 0 ? whyNone : `There are ${tools.length}, for ${services.join(", ")}.`}`,
      effect: "read" as const,
      inputSchema: z.toJSONSchema(findInput, { io: "input" }),
    },
    {
      name: CALL_TOOL,
      description:
        "Call a tool that find_tools found, by its name and with the input it takes. When otherNames has a better one, ask find_tools for it by name first.",
      // It can only have one mark, so it's that of the least harmless tool
      // behind it. What find_tools finds has each tool's own. With none there
      // yet, it can be any: an agent may keep the list it got while it waited.
      effect:
        (["destructive", "write"] as const).find(
          (each) => effects.length === 0 || effects.includes(each),
        ) ?? ("read" as const),
      inputSchema: z.toJSONSchema(callInput, { io: "input" }),
    },
  ];
}

export function refuse(error: z.ZodError): never {
  throw new ToolError("invalid_input", z.prettifyError(error));
}

/** What `find_tools` answers. */
export function findFor(
  toolboxes: readonly AnyToolbox[],
  input: unknown,
  whyNone: string,
  describe: (tool: Tool) => object = toMcpTool,
) {
  const { data, error } = findInput.safeParse(input);
  if (error) refuse(error);
  if (toolboxes.length === 0) throw new ToolError("not_allowed", whyNone);
  const { tools, others, notShown } = findTools(toolboxes, data.query);
  if (tools.length === 0) {
    const services = toolboxes.map(({ label }) => label).join(", ");
    throw new ToolError(
      "not_found",
      `No tool fits that. Try other words, or one of these: ${services}.`,
    );
  }
  return {
    tools: tools.map(describe),
    otherNames: others,
    ...(notShown > 0 && { andMore: notShown }),
  };
}
