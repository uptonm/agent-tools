import { ToolError } from "@agent-tools/internal";

/**
 * Sends one request to an address that somebody typed in. Whatever answers
 * could be anybody's, so nothing of it may get into an error: those are shown
 * and kept in the activity log.
 */

/** T3 Code cuts what it returns to an agent far below this. */
const MAX_BYTES = 1_000_000;

/** What Cloudflare answers when nobody is at the other end of a tunnel. */
const isNobodyThere = (status: number) => status > 500;

/** Nothing answered, so asking again may help. */
export class NoAnswer extends ToolError {
  constructor() {
    super(
      "upstream",
      "T3 Code doesn't answer. Is that machine awake, and is T3 Connect on?",
    );
  }
}

/** It answered with something that T3 Code wouldn't. */
export const unexpected = (status?: number) =>
  new ToolError(
    "upstream",
    `T3 Code sent an answer that Agent Tools doesn't understand${status ? ` (${status})` : ""}.`,
  );

export interface Answer {
  readonly status: number;
  /** Undefined when it was no JSON. */
  readonly body: unknown;
}

interface Request {
  readonly headers?: Readonly<Record<string, string>>;
  /** Makes it a POST. A form, or JSON. */
  readonly body?: URLSearchParams | object;
  /** Ends it, for all the requests of a step together. */
  readonly signal: AbortSignal;
}

async function readText({ body, status }: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop closes the connection.
  for await (const chunk of body ?? []) {
    size += chunk.length;
    if (size > MAX_BYTES) throw unexpected(status);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString();
}

/** The JSON of an answer. T3 Code may send it as an event, after news about the progress. */
function parse(text: string, type: string): unknown {
  try {
    if (!type.startsWith("text/event-stream")) return JSON.parse(text);
    const events = text.split(/\r?\n\r?\n/).flatMap((event) => {
      const data = event
        .split(/\r?\n/)
        .filter((line) => line.startsWith("data:"))
        .map((line) => line.slice("data:".length));
      return data.length > 0 ? [JSON.parse(data.join("\n"))] : [];
    });
    return events.findLast((event) => "result" in event || "error" in event);
  } catch {
    return undefined;
  }
}

/**
 * Returns whatever was answered, for the caller to judge. Never follows a
 * redirect, which could take a key somewhere else, and always checks the
 * certificate. Only throws when there's no answer, or far too much of one.
 */
export async function ask(
  url: string,
  { headers, body, signal }: Request,
): Promise<Answer> {
  const isForm = body instanceof URLSearchParams;
  try {
    const response = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: {
        ...(body && !isForm && { "content-type": "application/json" }),
        ...headers,
      },
      ...(body && { body: isForm ? body : JSON.stringify(body) }),
      redirect: "manual",
      signal,
    });
    const { status } = response;
    if (isNobodyThere(status)) throw new NoAnswer();
    const type = response.headers.get("content-type") ?? "";
    return { status, body: parse(await readText(response), type) };
  } catch (error) {
    // What the network says could quote the answer, so it isn't passed on.
    throw error instanceof ToolError ? error : new NoAnswer();
  }
}
