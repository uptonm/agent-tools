import type { z } from "zod";
import { ToolError } from "./errors";

const READ_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 30_000;
const READ_RETRIES = 2;

interface JsonPost<Schema extends z.ZodType> {
  url: string;
  headers: Record<string, string>;
  body: unknown;
  response: Schema;
  /**
   * Whether this changes anything. A read is tried again when the service is
   * down. A write never is, because the first try may have worked.
   */
  effect: "read" | "write";
  /** Turns the body of a refusal into an error, for services that say why. */
  explain?(body: unknown): ToolError | undefined;
}

interface Answer {
  status: number;
  ok: boolean;
  /** Undefined when it was not JSON. */
  body: unknown;
}

async function send(request: JsonPost<z.ZodType>): Promise<Answer> {
  const isRead = request.effect === "read";
  const response = await fetch(request.url, {
    method: "POST",
    headers: { "content-type": "application/json", ...request.headers },
    body: JSON.stringify(request.body),
    signal: AbortSignal.timeout(isRead ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS),
  });
  const text = await response.text();
  const { status, ok } = response;
  try {
    return { status, ok, body: JSON.parse(text) };
  } catch {
    return { status, ok, body: undefined };
  }
}

const isTimeout = (error: unknown) =>
  error instanceof Error && error.name === "TimeoutError";

/** Retries a read that failed fast. After a timeout there is no time left to. */
async function sendWithRetries(request: JsonPost<z.ZodType>): Promise<Answer> {
  const retries = request.effect === "read" ? READ_RETRIES : 0;
  for (let attempt = 0; ; attempt++) {
    const isLast = attempt === retries;
    try {
      const answer = await send(request);
      if (answer.status < 500 || isLast) return answer;
    } catch (error) {
      if (isLast || isTimeout(error)) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
  }
}

export async function postJson<Schema extends z.ZodType>(
  request: JsonPost<Schema>,
): Promise<z.output<Schema>> {
  const { host } = new URL(request.url);
  // For when nobody knows whether a write went through.
  const caution =
    request.effect === "write"
      ? " The change may have been saved, so check before trying again."
      : "";

  let answer: Answer;
  try {
    answer = await sendWithRetries(request);
  } catch (cause) {
    throw new ToolError("upstream", `${host} did not answer.${caution}`, {
      cause,
    });
  }

  const { status, ok, body } = answer;
  if (status === 401 || status === 403) {
    throw new ToolError("unauthorized", `${host} rejected the key.`);
  }
  if (status === 429) {
    throw new ToolError(
      "rate_limited",
      `${host} is limiting requests. Wait before trying again.`,
    );
  }
  if (!ok) {
    throw (
      request.explain?.(body) ??
      new ToolError(
        "upstream",
        `${host} returned ${status}.${status >= 500 ? caution : ""}`,
      )
    );
  }

  const parsed = request.response.safeParse(body);
  if (!parsed.success) {
    throw new ToolError(
      "upstream",
      `${host} sent an unexpected response.${caution}`,
      { cause: parsed.error },
    );
  }
  return parsed.data;
}
