import type { z } from "zod";
import { ToolError } from "./errors";

const READ_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 30_000;
const READ_RETRIES = 2;

/**
 * Whether a request changes anything. A read is tried again when the service
 * is down. A write never is, because the first try may have worked.
 */
type Effect =
  | { effect: "read"; method?: never }
  | { effect: "write"; method?: "PUT" | "PATCH" | "DELETE" };

type JsonRequest<Schema extends z.ZodType> = Effect & {
  url: string;
  headers: Record<string, string>;
  /** Sent as JSON, or as a form if it's URLSearchParams or FormData. Without a `method`, it's a POST with one and a GET without. */
  body?: unknown;
  response: Schema;
  /** Gives up on it earlier than its own time limit, such as when a whole series of requests has one. */
  signal?: AbortSignal | undefined;
  /** Require the service to receive the request at its original address. */
  redirect?: "error" | undefined;
  /** Turns the body of a refusal into an error, for services that say why. */
  explain?(body: unknown, status: number): ToolError | undefined;
};

interface Answer {
  status: number;
  ok: boolean;
  /** Undefined when it was not JSON. */
  body: unknown;
}

async function send(request: JsonRequest<z.ZodType>): Promise<Answer> {
  const isRead = request.effect === "read";
  const { url, headers, body } = request;
  const { method = body === undefined ? "GET" : "POST" } = request;
  const isForm = body instanceof URLSearchParams || body instanceof FormData;
  const limits = [
    AbortSignal.timeout(isRead ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS),
    ...(request.signal ? [request.signal] : []),
  ];
  const response = await fetch(url, {
    method,
    // Some services take a request that says JSON and has none for a broken one.
    headers:
      isForm || body === undefined
        ? headers
        : { "content-type": "application/json", ...headers },
    body: isForm ? body : JSON.stringify(body),
    signal: AbortSignal.any(limits),
    ...(request.redirect && { redirect: request.redirect }),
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
async function sendWithRetries(
  request: JsonRequest<z.ZodType>,
): Promise<Answer> {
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

export async function requestJson<Schema extends z.ZodType>(
  request: JsonRequest<Schema>,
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
  const explained = ok ? undefined : request.explain?.(body, status);
  if (explained) throw explained;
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
    throw new ToolError(
      "upstream",
      `${host} returned ${status}.${status >= 500 ? caution : ""}`,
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
