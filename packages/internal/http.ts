import type { z } from "zod";
import { ToolError } from "./errors";

const TIMEOUT_MS = 15_000;

interface JsonPost<Schema extends z.ZodType> {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  response: Schema;
}

export async function postJson<Schema extends z.ZodType>(
  request: JsonPost<Schema>,
): Promise<z.output<Schema>> {
  const { host } = new URL(request.url);

  let response: Response;
  let body: unknown;
  try {
    response = await fetch(request.url, {
      method: "POST",
      headers: { "content-type": "application/json", ...request.headers },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = response.ok ? await response.json() : undefined;
  } catch (cause) {
    throw new ToolError("upstream", `${host} did not answer with JSON.`, {
      cause,
    });
  }

  if (response.status === 401 || response.status === 403) {
    throw new ToolError("unauthorized", `${host} rejected the key.`);
  }
  if (!response.ok) {
    throw new ToolError("upstream", `${host} returned ${response.status}.`);
  }

  const parsed = request.response.safeParse(body);
  if (!parsed.success) {
    throw new ToolError("upstream", `${host} sent an unexpected response.`, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}
