import { postJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";

const ENDPOINT = "https://api.linear.app/graphql";

export interface LinearClient {
  query<Data extends z.ZodType>(
    document: string,
    variables: Record<string, unknown>,
    schema: Data,
  ): Promise<z.output<Data>>;
}

/** The only file that talks to Linear. */
export function createLinearClient(apiKey: string): LinearClient {
  return {
    async query(document, variables, schema) {
      const { data, errors } = await postJson({
        url: ENDPOINT,
        headers: { authorization: apiKey },
        body: { query: document, variables },
        response: z.object({
          data: z.unknown(),
          errors: z.array(z.object({ message: z.string() })).optional(),
        }),
      });
      if (errors?.length) {
        const messages = errors.map((error) => error.message);
        throw new ToolError("upstream", `Linear: ${messages.join("; ")}`);
      }
      const parsed = schema.safeParse(data);
      if (!parsed.success) {
        throw new ToolError("upstream", "Linear sent an unexpected response.", {
          cause: parsed.error,
        });
      }
      return parsed.data;
    },
  };
}
