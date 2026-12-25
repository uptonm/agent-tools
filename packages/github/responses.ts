import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { describeNeeded, isGranted, missingPermissions } from "./permissions";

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

/** Nothing was ever pushed there. For most of us, that's the same as not finding it. */
export class EmptyRepo extends ToolError {
  constructor(what: string) {
    super("not_found", `GitHub has no ${what}, because the repo is empty.`);
  }
}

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
    // Only for a look: `refusedChange` has its own words.
    case 409:
      return new EmptyRepo(what);
    case 422:
      return new ToolError("invalid_input", `GitHub can't run the ${what}.`);
    default:
      return new ToolError("upstream", `GitHub returned ${status}.`);
  }
}

/** For a change whose answer got lost. */
export const CHECK_FIRST =
  " The change may have been saved, so check before trying again.";

const refusalSchema = z.object({
  message: z.string(),
  errors: z
    .array(z.union([z.string(), z.object({ message: z.string().optional() })]))
    .catch([]),
});

/**
 * For a change that GitHub didn't make. Its own words say why, and can quote
 * what is in a private repo. So they only go in the preview, which isn't logged.
 */
export async function refusedChange(
  response: Response,
  what: string,
  granted: Granted,
): Promise<ToolError> {
  const { status, headers } = response;
  const body = await response.json().catch(() => undefined);
  const { data } = refusalSchema.safeParse(body);
  const reasons = data?.errors.map((each) =>
    typeof each === "string" ? each : each.message,
  );
  const said = data && [data.message, ...(reasons ?? [])].filter(Boolean);
  const preview = said && `GitHub says: ${said.join(" ")}`;

  const accepted = headers.get("x-accepted-github-permissions");
  const isAllowed = !accepted || isGranted(accepted, granted);
  const isLimited =
    headers.get("x-ratelimit-remaining") === "0" || headers.has("retry-after");
  if (status === 403 && isAllowed && !isLimited) {
    return new ToolError(
      "unauthorized",
      `GitHub doesn't let the App change ${what}. A rule of the repo may forbid it.`,
      { preview },
    );
  }
  if ([400, 405, 409, 422].includes(status)) {
    return new ToolError(
      "invalid_input",
      `GitHub refused this change to ${what}.`,
      { preview },
    );
  }
  if (status >= 500) {
    return new ToolError(
      "upstream",
      `GitHub returned ${status}.${CHECK_FIRST}`,
    );
  }
  return refusedError(response, what, granted);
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
