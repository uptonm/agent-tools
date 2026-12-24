import { ToolError, type ToolErrorCode } from "@agent-tools/internal";
import { z } from "zod";
import { ACCESS, type Access } from "./access";

const reasonsSchema = z
  .array(z.looseObject({ reason: z.string().optional() }))
  .default([]);
const bodySchema = z.object({
  error: z.object({
    message: z.string().default(""),
    errors: reasonsSchema,
    details: reasonsSchema,
  }),
});

/** For a token or a one-time code that Google doesn't take, or no longer. */
export class SignInRefused extends ToolError {
  constructor() {
    super(
      "unauthorized",
      "Google doesn't accept this sign-in. Connect Google again on the Connectors page.",
    );
  }
}

/** For when nobody knows whether Google got a call, or what it did with it. */
export class NoAnswer extends ToolError {
  constructor(message: string, options?: ErrorOptions) {
    super("upstream", message, options);
  }
}

export const notGranted = (access: Access) =>
  `Google access doesn't include ${ACCESS[access].label}. Connect Google again on the Connectors page and tick every box.`;

const RATE_LIMITS = [
  "rateLimitExceeded",
  "userRateLimitExceeded",
  "RATE_LIMIT_EXCEEDED",
];

interface Explanation {
  code: ToolErrorCode;
  message: string;
}

/** What Google's reasons mean for the caller, where its own words don't help. */
function explain(reasons: string[], access: Access): Explanation | undefined {
  const has = (...known: string[]) => known.some((r) => reasons.includes(r));
  if (has("insufficientPermissions", "ACCESS_TOKEN_SCOPE_INSUFFICIENT")) {
    return { code: "unauthorized", message: notGranted(access) };
  }
  if (has("accessNotConfigured", "SERVICE_DISABLED")) {
    const { label } = ACCESS[access];
    const message = `The ${label} API is off in the Google Cloud project. The owner turns it on there.`;
    return { code: "unauthorized", message };
  }
  if (has("cannotDownloadAbusiveFile")) {
    const message = "Google marked this file as harmful and won't send it.";
    return { code: "invalid_input", message };
  }
  if (has("exportSizeLimitExceeded")) {
    const message =
      "Google only exports documents up to 10 MB. Open this one in Drive.";
    return { code: "invalid_input", message };
  }
  return undefined;
}

/** Turns a failed response into an error that is safe to show and to log. */
export async function errorFrom(
  response: Response,
  access: Access,
): Promise<ToolError> {
  const { status } = response;
  const body = bodySchema.safeParse(
    await response.json().catch(() => undefined),
  );
  const { message, errors, details } = body.success
    ? body.data.error
    : { message: "", errors: [], details: [] };
  const reasons = [...errors, ...details].flatMap(({ reason }) => reason ?? []);

  if (status === 429 || RATE_LIMITS.some((limit) => reasons.includes(limit))) {
    const text = "Google's rate limit was reached. Try again in a minute.";
    return new ToolError("rate_limited", text);
  }
  const known = explain(reasons, access);
  if (known) return new ToolError(known.code, known.message);

  if (status === 401) return new SignInRefused();
  if (status === 403) {
    return new ToolError("unauthorized", "Google refused this (403).");
  }
  if (status >= 500) {
    return new ToolError("upstream", `Google returned ${status}.`);
  }
  // Google says what was wrong with a request, such as an unknown label.
  return new ToolError(
    status === 404 ? "not_found" : "invalid_input",
    `Google: ${message.slice(0, 200) || `Refused with ${status}.`}`,
  );
}
