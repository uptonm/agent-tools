import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { Access } from "../access";
import { NoAnswer, notGranted, SignInRefused } from "../errors";
import { SERVERS, type Server } from "./addresses";

const detailsSchema = z.object({
  code: z.number().optional(),
  message: z.string().optional(),
  details: z
    .array(z.looseObject({ reason: z.string().optional() }))
    .default([]),
});

/** A refusal comes as a result, as a JSON-RPC error, or as one of Google's own errors. */
const refusalSchema = z.object({
  result: z
    .object({
      isError: z.literal(true),
      content: z.array(z.looseObject({ text: z.string().optional() })),
      // Not every server sends this yet.
      _meta: z.object({ "google.com/error": detailsSchema }).optional(),
    })
    .optional(),
  error: detailsSchema.optional(),
});

/** The API's name is in Google's text, because a server can need more than its own. */
const nameOfApi = (message: string) =>
  message.match(/\b[a-z]+\.googleapis\.com\b/)?.[0];

/** JSON-RPC's own code for "something broke here". With all its others, the call was turned away. */
const INTERNAL_ERROR = -32603;

/** As in HTTP, or 0 when Google doesn't say. */
function codeOf(status: number, code = 0): number {
  if (status >= 400) return status;
  if (code >= 0) return code;
  return code === INTERNAL_ERROR ? 500 : 400;
}

const refuse = (code: "not_allowed" | "invalid_input", message: string) =>
  new ToolError(code, message);

/** Google's refusal in words for the caller. `status` is that of the HTTP response. */
export function refusalFrom(
  status: number,
  body: unknown,
  server: Server,
  access: Access,
): ToolError {
  const { label, host } = SERVERS[server];
  const { result, error } = refusalSchema.safeParse(body).data ?? {};
  const meta = result?._meta?.["google.com/error"] ?? error;
  const text =
    result?.content.map(({ text }) => text ?? "").join(" ") ??
    error?.message ??
    "";
  const reasons = meta?.details.flatMap(({ reason }) => reason ?? []) ?? [];
  const has = (...known: string[]) => known.some((r) => reasons.includes(r));
  const code = codeOf(status, meta?.code);

  if (code === 401) return new SignInRefused();
  if (has("UserDeniedAction")) {
    return refuse("not_allowed", "The owner said no. Nothing was changed.");
  }
  if (
    has("ACCESS_TOKEN_SCOPE_INSUFFICIENT", "insufficientPermissions") ||
    /insufficient (authentication )?scopes?/i.test(text)
  ) {
    return new ToolError("unauthorized", notGranted(access));
  }
  if (
    has("SERVICE_DISABLED", "accessNotConfigured") ||
    /has not been used in project|it is disabled/i.test(text)
  ) {
    return new ToolError(
      "unauthorized",
      `${nameOfApi(text) ?? host} is off in the Google Cloud project. The owner turns it on there.`,
    );
  }
  if (code === 429 || has("RATE_LIMIT_EXCEEDED")) {
    return new ToolError(
      "rate_limited",
      `${label} has a limit for agents, per minute and per day, and it was reached. Try again in a few minutes, or tomorrow.`,
    );
  }
  const words = `Google: ${text.slice(0, 200) || `Refused with ${code || status}.`}`;
  if (code === 404 || /\bnot found\b/i.test(text)) {
    return new ToolError("not_found", words);
  }
  if (code === 403) return new ToolError("unauthorized", words);
  if (code >= 500) return new NoAnswer(words);
  // Without a code, nobody knows how far it got.
  return code > 0 ? refuse("invalid_input", words) : new NoAnswer(words);
}
