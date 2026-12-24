import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { LinearClient } from "../client";

interface Mutation<Result extends z.ZodType> {
  /** Asks for `success`, and for what `result` checks. */
  document: string;
  /** The mutation's name at Linear, under which it answers. */
  field: string;
  variables: Record<string, unknown>;
  result: Result;
  /** What didn't happen, for when Linear says no without a reason: "update the issue". */
  toDo: string;
}

/** Sends one change. Linear says with each one whether it worked. */
export async function save<Result extends z.ZodType>(
  client: LinearClient,
  { document, field, variables, result, toDo }: Mutation<Result>,
): Promise<z.output<Result>> {
  const payload = z.object({ success: z.boolean() }).and(result);
  const answer = await client.mutate(
    document,
    variables,
    z.object({ [field]: payload }),
  );
  const saved = answer[field];
  if (saved?.success) return saved;
  throw new ToolError("upstream", `Linear did not ${toDo}.`);
}
