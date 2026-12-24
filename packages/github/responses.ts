import { ToolError } from "@agent-tools/internal";
import type { z } from "zod";
import { describeNeeded, missingPermissions } from "./permissions";

/** GitHub's own error text is never passed on: it can quote what is in a private repo. */

type Granted = Record<string, string>;

const notFound = (what: string) =>
  new ToolError("not_found", `GitHub has no ${what}, or the App can't see it.`);

const rateLimited = (reset?: string | null) => {
  const at = reset && new Date(Number(reset) * 1000).toISOString();
  const when = at ? `after ${at}` : "in a few minutes";
  return new ToolError(
    "rate_limited",
    `GitHub's rate limit is used up. Try again ${when}.`,
  );
};

/** `accepted` is what GitHub says the request needed, if it does: `contents=write`. */
function forbidden(what: string, granted: Granted, accepted?: string | null) {
  const needed = accepted
    ? describeNeeded(accepted)
    : missingPermissions(granted).join(", ");
  return new ToolError(
    "unauthorized",
    needed
      ? `The GitHub App is missing a permission: ${needed}. Add it in the App's settings on GitHub, then accept it on the installation.`
      : `GitHub doesn't let the App see ${what}.`,
  );
}

/** For a response that isn't a 2xx. */
export function refusedError(
  { status, headers }: Response,
  what: string,
  granted: Granted,
): ToolError {
  const isLimited =
    headers.get("x-ratelimit-remaining") === "0" || headers.has("retry-after");
  if (status === 429 || (status === 403 && isLimited)) {
    return rateLimited(headers.get("x-ratelimit-reset"));
  }
  switch (status) {
    case 401:
      return new ToolError("unauthorized", "GitHub rejected the App's token.");
    case 403:
      return forbidden(
        what,
        granted,
        headers.get("x-accepted-github-permissions"),
      );
    case 404:
    case 410:
      return notFound(what);
    case 406:
      return new ToolError(
        "upstream",
        `GitHub won't show the ${what}: it is too large.`,
      );
    case 422:
      return new ToolError("invalid_input", `GitHub can't run the ${what}.`);
    default:
      return new ToolError("upstream", `GitHub returned ${status}.`);
  }
}

/** For GraphQL, which answers 200 and names the kind of error. */
export function queryError(
  type: string | undefined,
  what: string,
  granted: Granted,
): ToolError {
  switch (type) {
    case "NOT_FOUND":
      return notFound(what);
    case "FORBIDDEN":
      return forbidden(what, granted);
    case "RATE_LIMITED":
      return rateLimited();
    default:
      return new ToolError("upstream", `GitHub couldn't look up the ${what}.`);
  }
}

export async function readJson<Schema extends z.ZodType>(
  response: Response,
  schema: Schema,
): Promise<z.output<Schema>> {
  const body = await response.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ToolError("upstream", "GitHub sent an unexpected response.", {
      cause: parsed.error,
    });
  }
  return parsed.data;
}
