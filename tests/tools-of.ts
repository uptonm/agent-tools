import type { Connector, ToolContext } from "@agent-tools/internal";

/**
 * The tools of one connector that only look, for tests of an agent that starts
 * without a single ID or name. Such a test only uses what it found before.
 */
export function toolsOf(
  { service, tools }: Pick<Connector, "service" | "tools">,
  fields: Record<string, string>,
) {
  const context: ToolContext = {
    userId: "user_owner",
    keys: { read: async () => fields },
  };
  return async (name: string, input: object = {}) => {
    const tool = tools.find((each) => each.name === `${service}_${name}`);
    if (tool?.effect !== "read") throw new Error(`${name} doesn't only look.`);
    // biome-ignore lint/suspicious/noExplicitAny: each test checks the shape it needs.
    const output = (await tool.run(input, context)) as any;
    return output.content ?? output;
  };
}
