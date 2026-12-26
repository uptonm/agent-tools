import { pathPart, requestJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { OPTIONAL_SCOPES, type OptionalScope } from "./scopes";

const API = "https://api.cloudflare.com/client/v4";
/** Stops a list that never ends. */
const MAX_PAGES = 100;

const refusalSchema = z.object({
  errors: z.array(z.object({ code: z.number(), message: z.string() })).min(1),
});

/** Cloudflare's codes for an address it can't make sense of, such as one with a made-up ID. */
const NO_SUCH_ADDRESS = [7000, 7003];
/** Its code for a token that ended or was revoked. */
const TOKEN_ENDED = 9109;
/** The account token verification endpoint's code for an invalid API token. */
const INVALID_ACCOUNT_TOKEN = 1000;

/** Where somebody sets up Zero Trust, which Access is a part of. */
export const ZERO_TRUST = "https://one.dash.cloudflare.com";
const ACCESS = /^\/accounts\/[^/]+\/access\//;

export type Query = Record<string, string | undefined>;

const pageInfoSchema = z.object({
  total_pages: z.number().optional(),
  total_count: z.number().optional(),
});

const count = z.number().int().nonnegative();
const strictPageInfoSchema = z.object({
  total_pages: count.optional(),
  total_count: count.optional(),
  page: z.number().int().positive().optional(),
  per_page: z.number().int().positive().optional(),
});

/** Not every list says how many pages there are. */
function isLastPage(
  { total_pages, total_count }: z.output<typeof pageInfoSchema>,
  page: number,
  perPage: number,
  found: number,
): boolean {
  if (total_pages !== undefined) return page >= total_pages;
  if (total_count !== undefined) return page * perPage >= total_count;
  return found < perPage;
}

const cursorSchema = z.object({ cursor: z.string().optional() });

/** GraphQL answers with status 200 when it refuses, too. */
const graphSchema = z.object({
  data: z.unknown(),
  errors: z.array(z.object({ message: z.string() })).nullish(),
});
const NOT_ALLOWED = /not authorized|^unauthorized$/i;

export interface CloudflareClient {
  /** The same client, for calls that take a permission the user may have left out. A refusal then names it. */
  needing(scope: OptionalScope): CloudflareClient;
  get<Schema extends z.ZodType>(
    path: string,
    result: Schema,
  ): Promise<z.output<Schema>>;
  /** Every item, fetching the next page only once it's needed. */
  each<Schema extends z.ZodType>(
    path: string,
    query: Query,
    item: Schema,
    perPage?: number,
    options?: { strict?: boolean },
  ): AsyncGenerator<z.output<Schema>>;
  /** The same for a list whose pages have no numbers, only a pointer to the next one. */
  eachByCursor<Schema extends z.ZodType>(
    path: string,
    item: Schema,
  ): AsyncGenerator<z.output<Schema>>;
  /** Asks Cloudflare's analytics, which only take GraphQL. Never changes anything. */
  analyze<Schema extends z.ZodType>(
    query: string,
    variables: Record<string, unknown>,
    data: Schema,
  ): Promise<z.output<Schema>>;
  change<Schema extends z.ZodType>(
    method: "POST" | "PUT" | "PATCH" | "DELETE",
    path: string,
    body: unknown,
    result: Schema,
  ): Promise<z.output<Schema>>;
}

/** Every answer has what was asked for in `result`. */
const envelopeOf = <Schema extends z.ZodType>(result: Schema) =>
  z
    .object({ result: z.unknown(), success: z.literal(true).optional() })
    .transform((envelope) => envelope.result)
    .pipe(result);

interface Options {
  /** What to do when Cloudflare no longer accepts the token. */
  startAgain?: string;
  /** The time limit for everything this client does. */
  signal?: AbortSignal;
  /** The permission that its calls take. */
  needed?: OptionalScope;
}

/** Check the original value without turning a permissions or transport failure into proof of revocation. */
export async function verifyAccountToken(
  accountId: string,
  tokenId: string,
  value: string,
): Promise<"active" | "rejected" | "unknown"> {
  const rejected = new ToolError(
    "unauthorized",
    "Cloudflare rejected the original token.",
  );
  try {
    await requestJson({
      url: `${API}/accounts/${pathPart(accountId)}/tokens/verify`,
      headers: { authorization: `Bearer ${value}` },
      response: envelopeOf(
        z.object({ id: z.literal(tokenId), status: z.literal("active") }),
      ),
      effect: "read",
      redirect: "error",
      explain: (body, status) =>
        status === 401 &&
        refusalSchema
          .safeParse(body)
          .data?.errors.some(({ code }) => code === INVALID_ACCOUNT_TOKEN)
          ? rejected
          : undefined,
    });
    return "active";
  } catch (error) {
    return error === rejected ? "rejected" : "unknown";
  }
}

/** Such as a time that the plan doesn't keep. */
const analyticsRefused = ({ message }: { message: string }) =>
  new ToolError("invalid_input", "Cloudflare's analytics refused this.", {
    preview: `Cloudflare says: ${message}`,
  });

/** The only file that talks to Cloudflare's API. Build a path from anything that isn't ours with `pathPart`. */
export function createCloudflareClient(
  token: string,
  {
    startAgain = "Connect Cloudflare again on the Connectors page",
    signal,
    needed,
  }: Options = {},
): CloudflareClient {
  const headers = { authorization: `Bearer ${token}` };
  const missing =
    needed &&
    `This takes the permission "${OPTIONAL_SCOPES[needed]}". ${startAgain}, and leave that one on.`;

  const notAllowed = (path: string, itsCode?: string, preview?: string) => {
    const isAccess = ACCESS.test(path);
    const noZeroTrust = `Zero Trust isn't set up in the account yet. Open ${ZERO_TRUST} once and choose a plan: the free one is enough.`;
    const why = isAccess
      ? missing
        ? `${missing} Or ${noZeroTrust}`
        : `Most likely, ${noZeroTrust}`
      : (missing ?? `${startAgain}.`);
    const role = isAccess
      ? "Otherwise, your own role in the account may not allow it."
      : "If that doesn't help, your own role in the account may not allow it.";
    const refused = `Cloudflare doesn't allow this sign-in to ${isAccess ? "use Access" : "do that"}`;
    return new ToolError(
      "unauthorized",
      `${[refused, itsCode].filter(Boolean).join(" ")}. ${why} ${role}`,
      { preview },
    );
  };

  const explainAt = (path: string) => (body: unknown, status: number) => {
    const [error] = refusalSchema.safeParse(body).data?.errors ?? [];
    const itsCode = error && `(its code ${error.code})`;
    // Cloudflare may quote a record, and only a preview stays out of the activity log.
    const preview =
      error && `Cloudflare says: ${error.message.replaceAll(token, "[token]")}`;
    if (status === 401 || error?.code === TOKEN_ENDED) {
      return new ToolError(
        "unauthorized",
        `Cloudflare didn't accept the sign-in. ${startAgain}.`,
      );
    }
    if (status === 403) return notAllowed(path, itsCode, preview);
    if (!error || status === 429 || status >= 500) return undefined;
    const isUnknown = status === 404 || NO_SUCH_ADDRESS.includes(error.code);
    return isUnknown
      ? new ToolError("not_found", `Cloudflare doesn't have that ${itsCode}.`, {
          preview,
        })
      : new ToolError("invalid_input", `Cloudflare refused this ${itsCode}.`, {
          preview,
        });
  };

  const tooManyPages = () =>
    new ToolError("upstream", `Cloudflare sent over ${MAX_PAGES} pages.`);

  return {
    needing: (scope) =>
      createCloudflareClient(token, {
        startAgain,
        signal,
        needed: scope,
      }),

    get: (path, result) =>
      requestJson({
        url: `${API}${path}`,
        headers,
        response: envelopeOf(result),
        effect: "read",
        signal,
        explain: explainAt(path),
      }),

    async *each(path, query, item, perPage = 50, { strict = false } = {}) {
      const itemsSchema = z.array(item);
      const pageSchema = strict
        ? z.object({
            success: z.literal(true),
            result: itemsSchema,
            result_info: strictPageInfoSchema.optional(),
          })
        : z.object({
            result: itemsSchema.nullish(),
            result_info: pageInfoSchema.nullish(),
          });
      const incomplete = () =>
        new ToolError("upstream", "Cloudflare didn't return a complete list.");
      let expectedItems = 0;
      let expectedPages = 0;
      let seen = 0;
      for (let page = 1; page <= MAX_PAGES; page++) {
        const url = new URL(`${API}${path}`);
        for (const [name, value] of Object.entries({
          ...query,
          page: String(page),
          per_page: String(perPage),
        })) {
          if (value !== undefined) url.searchParams.set(name, value);
        }
        const { result, result_info } = await requestJson({
          url: url.href,
          headers,
          response: pageSchema,
          effect: "read",
          signal,
          explain: explainAt(path),
        });
        const items = result ?? [];
        let size = perPage;
        if (strict) {
          const info = strictPageInfoSchema.parse(result_info ?? {});
          if (info.page !== undefined && info.page !== page) throw incomplete();
          size = info.per_page ?? perPage;
          expectedItems = Math.max(expectedItems, info.total_count ?? 0);
          expectedPages = Math.max(expectedPages, info.total_pages ?? 0);
          seen += items.length;
        }
        yield* items;
        if (isLastPage(result_info ?? {}, page, size, items.length)) {
          if (strict && (seen < expectedItems || page < expectedPages))
            throw incomplete();
          return;
        }
      }
      throw tooManyPages();
    },

    async *eachByCursor(path, item) {
      const pageSchema = z.object({
        result: z.array(item).nullish(),
        result_info: cursorSchema.nullish(),
      });
      let cursor = "";
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { result, result_info } = await requestJson({
          url: `${API}${path}${cursor && `?${new URLSearchParams({ cursor })}`}`,
          headers,
          response: pageSchema,
          effect: "read",
          signal,
          explain: explainAt(path),
        });
        yield* result ?? [];
        cursor = result_info?.cursor ?? "";
        if (!cursor) return;
      }
      throw tooManyPages();
    },

    async analyze(query, variables, data) {
      const answer = await requestJson({
        url: `${API}/graphql`,
        headers,
        body: { query, variables },
        response: graphSchema,
        effect: "read",
        signal,
        explain: (body, status) => {
          if (status === 403) return notAllowed("/graphql");
          const [error] = graphSchema.safeParse(body).data?.errors ?? [];
          return error && status === 400
            ? analyticsRefused(error)
            : explainAt("/graphql")(body, status);
        },
      });
      const [error] = answer.errors ?? [];
      if (error && NOT_ALLOWED.test(error.message))
        throw notAllowed("/graphql");
      if (error) throw analyticsRefused(error);
      const parsed = data.safeParse(answer.data);
      if (parsed.success) return parsed.data;
      throw new ToolError(
        "upstream",
        "Cloudflare's analytics sent an unexpected response.",
        { cause: parsed.error },
      );
    },

    change: (method, path, body, result) =>
      requestJson({
        url: `${API}${path}`,
        headers,
        body,
        response: envelopeOf(result),
        effect: "write",
        signal,
        ...(method !== "POST" && { method }),
        explain: explainAt(path),
      }),
  };
}

export async function takeItems<Item>(
  items: AsyncGenerator<Item>,
  limit: number,
): Promise<{ items: Item[]; hasMore: boolean }> {
  const taken: Item[] = [];
  for await (const item of items) {
    if (taken.length === limit) return { items: taken, hasMore: true };
    taken.push(item);
  }
  return { items: taken, hasMore: false };
}
