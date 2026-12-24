import { requestJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";

const ENDPOINT = "https://api.linear.app/graphql";

const errorSchema = z.object({
  message: z.string(),
  extensions: z
    .object({
      code: z.string().optional(),
      userPresentableMessage: z.string().optional(),
    })
    .optional(),
});
const errorsSchema = z.array(errorSchema);

type Send = <Data extends z.ZodType>(
  document: string,
  variables: Record<string, unknown>,
  schema: Data,
) => Promise<z.output<Data>>;

export interface LinearClient {
  /** Tried again when Linear is down. */
  query: Send;
  /** Sent once: Linear can't tell a second try from a second change. */
  mutate: Send;
  /** What Linear couldn't answer, when it did answer the rest. */
  readonly warnings: readonly string[];
}

function toToolError(errors: z.output<typeof errorsSchema>): ToolError {
  // Comments get the second wording, everything else the first.
  const [, missing] =
    errors[0]?.message.match(/^Entity not found: (\w+)/) ??
    errors[0]?.message.match(/^(\w+) not found/) ??
    [];
  if (missing) {
    return new ToolError(
      "not_found",
      `Linear has no such ${missing.toLowerCase()}.`,
    );
  }
  const text = errors.map(({ message, extensions }) => {
    const detail = extensions?.userPresentableMessage;
    return detail && detail !== message ? `${message}: ${detail}` : message;
  });
  const message = `Linear: ${text.join("; ")}`;
  switch (errors[0]?.extensions?.code) {
    case "AUTHENTICATION_ERROR":
      return new ToolError("unauthorized", message);
    case "RATELIMITED":
      return new ToolError("rate_limited", message);
    case "INPUT_ERROR":
      return new ToolError("invalid_input", message);
    default:
      return new ToolError("upstream", message);
  }
}

/** Linear explains some refusals in the body of a 400. */
function explain(body: unknown, status: number): ToolError | undefined {
  if (status !== 400) return undefined;
  const parsed = z.object({ errors: errorsSchema.min(1) }).safeParse(body);
  return parsed.success ? toToolError(parsed.data.errors) : undefined;
}

/** The only file that talks to Linear. Make one client for each tool call. */
export function createLinearClient(apiKey: string): LinearClient {
  const warnings: string[] = [];

  const sendAs =
    (effect: "read" | "write"): Send =>
    async (document, variables, schema) => {
      const { data, errors = [] } = await requestJson({
        url: ENDPOINT,
        headers: { authorization: apiKey },
        body: { query: document, variables },
        effect,
        explain,
        response: z.object({
          data: z.unknown(),
          errors: errorsSchema.optional(),
        }),
      });
      const parsed = schema.safeParse(data);
      if (parsed.success) {
        warnings.push(...errors.map(({ message }) => message));
        return parsed.data;
      }
      if (errors.length > 0) throw toToolError(errors);
      throw new ToolError("upstream", "Linear sent an unexpected response.", {
        cause: parsed.error,
      });
    };

  return { query: sendAs("read"), mutate: sendAs("write"), warnings };
}
