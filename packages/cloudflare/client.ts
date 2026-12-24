import { requestJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";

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

/** Where somebody sets up Zero Trust, which Access is a part of. */
export const ZERO_TRUST = "https://one.dash.cloudflare.com";
const ACCESS = /^\/accounts\/[^/]+\/access\//;

export type Query = Record<string, string | undefined>;

const pageInfoSchema = z.object({
  total_pages: z.number().optional(),
  total_count: z.number().optional(),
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

export interface CloudflareClient {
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
  ): AsyncGenerator<z.output<Schema>>;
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
    .object({ result: z.unknown() })
    .transform((envelope) => envelope.result)
    .pipe(result);

interface Options {
  /** What to do when Cloudflare no longer accepts the token. */
  startAgain?: string;
  /** The time limit for everything this client does. */
  signal?: AbortSignal;
}

/** The only file that talks to Cloudflare's API. Build a path from anything that isn't ours with `pathPart`. */
export function createCloudflareClient(
  token: string,
  {
    startAgain = "Connect Cloudflare again on the Connectors page",
    signal,
  }: Options = {},
): CloudflareClient {
  const headers = { authorization: `Bearer ${token}` };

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
    if (status === 403) {
      const [what, why] = ACCESS.test(path)
        ? [
            "use Access",
            `Most likely, Zero Trust isn't set up in the account yet. Open ${ZERO_TRUST} once and choose a plan: the free one is enough. Otherwise, your own role in the account may not allow it.`,
          ]
        : [
            "do that",
            `${startAgain}. If that doesn't help, your own role in the account may not allow it.`,
          ];
      const refused = `Cloudflare doesn't allow this sign-in to ${what}`;
      return new ToolError(
        "unauthorized",
        `${[refused, itsCode].filter(Boolean).join(" ")}. ${why}`,
        { preview },
      );
    }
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

  return {
    get: (path, result) =>
      requestJson({
        url: `${API}${path}`,
        headers,
        response: envelopeOf(result),
        effect: "read",
        signal,
        explain: explainAt(path),
      }),

    async *each(path, query, item, perPage = 50) {
      const pageSchema = z.object({
        result: z.array(item).nullish(),
        result_info: pageInfoSchema.nullish(),
      });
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
        yield* items;
        if (isLastPage(result_info ?? {}, page, perPage, items.length)) return;
      }
      throw new ToolError(
        "upstream",
        `Cloudflare sent over ${MAX_PAGES} pages.`,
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
