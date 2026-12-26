import { fileInput, ToolError } from "@agent-tools/internal";
import type {
  ApiCall,
  ApiInput,
  ApiInputType,
} from "@agent-tools/internal/api";
import { z } from "zod";

function valueSchema(input: ApiInput, type: ApiInputType): z.ZodType {
  const { choices, minimum, maximum, maximumLength } = input;
  switch (type) {
    case "integer":
    case "number": {
      const number = type === "integer" ? z.number().int() : z.number();
      return number
        .min(minimum ?? -Number.MAX_VALUE)
        .max(maximum ?? Number.MAX_VALUE);
    }
    case "boolean":
      return z.boolean();
    case "array":
      return z.array(z.unknown());
    case "object":
      return z.record(z.string(), z.unknown());
    default:
      return choices?.length
        ? z.enum(choices)
        : z.string().max(maximumLength ?? Number.MAX_SAFE_INTEGER);
  }
}

function inputSchema(input: ApiInput, isFile: boolean): z.ZodType {
  const { type, items } = input;
  let schema = valueSchema(input, type);
  if (type === "array" || type === "object") {
    const json =
      type === "array" && items ? z.array(valueSchema(input, items)) : schema;
    // Inputs stay flat. Keep the JSON text intact for approvals and the log.
    schema = z.string().refine((text) => {
      try {
        return json.safeParse(JSON.parse(text)).success;
      } catch {
        return false;
      }
    }, "Enter JSON of the type named by this input.");
  }
  // Then whoever approves it, or reads what waits, gets its size and not its text.
  if (isFile) schema = fileInput();
  return (input.required ? schema : schema.optional()).describe(
    input.description,
  );
}

export function schemaOf({ inputs, media }: Pick<ApiCall, "inputs" | "media">) {
  return z.object(
    Object.fromEntries(
      inputs.map((input) => [
        input.name,
        inputSchema(input, media === "image/jpeg" && !!input.whole),
      ]),
    ),
  );
}

export function requestValue(input: ApiInput, value: unknown): unknown {
  if (value === undefined) return undefined;
  if (
    typeof value !== "string" ||
    (input.type !== "array" && input.type !== "object")
  )
    return value;
  try {
    return JSON.parse(value);
  } catch {
    throw new ToolError(
      "invalid_input",
      "Enter JSON of the type named by this input.",
    );
  }
}
