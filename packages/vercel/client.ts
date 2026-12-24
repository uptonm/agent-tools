import { requestJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";

const API = "https://api.vercel.com";

const refusalSchema = z.object({ error: z.object({ message: z.string() }) });

type Query = Record<string, string | undefined>;

export interface VercelClient {
  get<Data extends z.ZodType>(
    path: string,
    query: Query,
    response: Data,
  ): Promise<z.output<Data>>;
}

/** The only file that talks to Vercel. It can only read. */
export function createVercelClient(token: string, team: string): VercelClient {
  function explain(body: unknown, status: number): ToolError | undefined {
    if (status !== 404 && status !== 400) return undefined;
    const refusal = refusalSchema.safeParse(body);
    if (!refusal.success) return undefined;
    const reason = refusal.data.error.message.replaceAll(token, "[token]");
    return new ToolError(
      status === 404 ? "not_found" : "invalid_input",
      `Vercel: ${reason}`,
    );
  }

  return {
    get(path, query, response) {
      const url = new URL(path, API);
      for (const [name, value] of Object.entries({ slug: team, ...query })) {
        if (value !== undefined) url.searchParams.set(name, value);
      }
      return requestJson({
        url: url.href,
        headers: { authorization: `Bearer ${token}` },
        response,
        effect: "read",
        explain,
      });
    },
  };
}
