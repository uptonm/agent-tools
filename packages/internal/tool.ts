import { z } from "zod";
import { ToolError } from "./errors";
import type { KeyStore, Service } from "./key-store/key-store";

/**
 * What a tool does to the world. `read` only looks. `write` only adds.
 * `destructive` replaces or removes something, even if it can be undone.
 */
export type ToolEffect = "read" | "write" | "destructive";

export interface ToolContext {
  readonly userId: string;
  readonly keys: KeyStore;
}

interface ToolBasics<Input extends z.ZodObject, Context> {
  readonly name: `${Service}_${string}`;
  readonly description: string;
  readonly input: Input;
  /** Set when `run` returns a `file`, made with `toolFile`. */
  readonly returnsFile?: true;
  /** Inputs such as a message's text. The activity log keeps only their length. */
  readonly privateInputs?: readonly Extract<keyof z.input<Input>, string>[];
  run(input: z.output<Input>, context: Context): Promise<unknown>;
}

interface ReadTool<Input extends z.ZodObject, Context>
  extends ToolBasics<Input, Context> {
  readonly effect: "read";
}

/** Gets a `confirm` input, and doesn't run without it. */
interface ChangingTool<Input extends z.ZodObject, Context>
  extends ToolBasics<Input, Context> {
  readonly effect: "write" | "destructive";
  /** What it's about to do, for the refusal: "create issue ...". */
  action(input: z.output<Input>): string;
}

/** `Context` is what `run` gets. Connectors can prepare their own. */
export type ToolDefinition<Input extends z.ZodObject, Context = ToolContext> =
  ReadTool<Input, Context> | ChangingTool<Input, Context>;

/** What the apps see: input arrives unchecked and `run` validates it. */
export interface Tool {
  readonly name: string;
  readonly description: string;
  readonly effect: ToolEffect;
  readonly returnsFile: boolean;
  readonly privateInputs?: readonly string[];
  readonly inputSchema: z.core.JSONSchema.ObjectSchema;
  /** Throws the ToolError that `run` would for bad input or a missing confirmation. */
  check(input: unknown): void;
  run(input: unknown, context: ToolContext): Promise<unknown>;
}

const CONFIRM = {
  confirm: z
    .boolean()
    .default(false)
    .describe("Must be true, or nothing is changed."),
};
const confirmSchema = z.looseObject(CONFIRM);

function check<Schema extends z.ZodType>(
  schema: Schema,
  input: unknown,
): z.output<Schema> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new ToolError("invalid_input", z.prettifyError(parsed.error));
}

export function defineTool<Input extends z.ZodObject>(
  definition: ToolDefinition<Input>,
): Tool {
  const { name, description, effect, input } = definition;
  const shown = effect === "read" ? input : input.extend(CONFIRM);

  /** The values for `run`, or a ToolError. */
  function prepare(rawInput: unknown): z.output<Input> {
    if (definition.effect === "read") return check(input, rawInput);
    // Taken out first, so the tool's own checks never see it.
    const { confirm, ...rest } = check(confirmSchema, rawInput);
    const values = check(input, rest);
    if (!confirm) {
      throw new ToolError(
        "confirmation_required",
        `Refusing to ${definition.action(values)} without confirmation. Nothing was changed. Send confirm: true, or --confirm in the CLI.`,
      );
    }
    return values;
  }

  return {
    name,
    description,
    effect,
    returnsFile: definition.returnsFile ?? false,
    privateInputs: definition.privateInputs,
    inputSchema: {
      ...z.toJSONSchema(shown, { io: "input" }),
      type: "object",
    },
    check: (rawInput) => void prepare(rawInput),
    run: async (rawInput, context) =>
      definition.run(prepare(rawInput), context),
  };
}
