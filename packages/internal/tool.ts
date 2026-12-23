import { z } from "zod";
import { ToolError } from "./errors";
import type { KeyStore, Service } from "./key-store/key-store";

export type ToolEffect = "read" | "write" | "destructive";

export interface ToolContext {
  readonly userId: string;
  readonly keys: KeyStore;
}

interface ToolDefinition<Input extends z.ZodObject> {
  readonly name: `${Service}_${string}`;
  readonly description: string;
  readonly effect: ToolEffect;
  readonly input: Input;
  run(input: z.output<Input>, context: ToolContext): Promise<unknown>;
}

/** What the apps see: input arrives unchecked and `run` validates it. */
export interface Tool {
  readonly name: string;
  readonly description: string;
  readonly effect: ToolEffect;
  readonly inputSchema: z.core.JSONSchema.ObjectSchema;
  run(input: unknown, context: ToolContext): Promise<unknown>;
}

export function defineTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input>,
): Tool {
  const { name, description, effect, input } = definition;
  return {
    name,
    description,
    effect,
    inputSchema: {
      ...z.toJSONSchema(input, { io: "input" }),
      type: "object",
    },
    async run(rawInput, context) {
      const parsed = input.safeParse(rawInput);
      if (!parsed.success) {
        throw new ToolError("invalid_input", z.prettifyError(parsed.error));
      }
      return definition.run(parsed.data, context);
    },
  };
}
