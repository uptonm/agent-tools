import {
  askDevice,
  type Device,
  type DeviceAnswer,
  type DeviceRequest,
  hideSecrets,
  isConsoleApp,
  makeSure,
  pathPart,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiRecord } from "./record";

const NETWORK_APP = "/proxy/network";
const OFFICIAL = `${NETWORK_APP}/integration/v1`;
const PAGE_SIZE = 100;
/** Stops a controller that keeps promising more. */
const MAX_PAGES = 50;

const MAYBE_CHANGED =
  " The change may have been made, so check before trying again.";

const recordSchema = z.record(z.string(), z.unknown());

/** What the Network app's own API answers. It can refuse with status 200. */
const answerSchema = z.object({
  meta: z.object({ rc: z.string(), msg: z.string().optional() }).optional(),
  data: z.array(z.unknown()),
});

const officialSitesSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullish(),
      internalReference: z.string().nullish(),
    }),
  ),
});

export type LogCategory = "all" | "critical";

interface UnifiSettings {
  address: string;
  apiKey: string;
  site: string;
  acceptSelfSigned: string | undefined;
}

export type UnifiClient = ReturnType<typeof createUnifiClient>;

const APP = `${NETWORK_APP}/api`;
export const isNetwork = isConsoleApp(APP);
/** For a search, which must not take just any device for a console. */
export const isSurelyNetwork = isConsoleApp(APP, { mustSayConsole: true });

/**
 * The only file that talks to the UniFi controller. It has two APIs that take
 * the same key. The Network app's own one knows everything but isn't
 * documented. The official one is, and is the only one with vouchers, device
 * restarts and guest access. Secrets are hidden before anything leaves here.
 */
export function createUnifiClient({
  address,
  apiKey,
  site,
  acceptSelfSigned,
}: UnifiSettings) {
  const device: Device = { label: "UniFi", address, acceptSelfSigned };
  let checked: Promise<void> | undefined;

  /** The body of the answer, or undefined when there is none. */
  async function ask(request: DeviceRequest): Promise<unknown> {
    checked ??= makeSure(device, isNetwork);
    await checked;
    const answer = await askDevice(device, {
      ...request,
      headers: { "x-api-key": apiKey, accept: "application/json" },
    });
    const body = hideSecrets(readJson(answer));
    refuse(answer.status, body, request.effect);
    return body;
  }

  const get = (path: string) => ask({ path, effect: "read" });

  /** The Network app's own API. */
  async function askNetworkApp(request: DeviceRequest): Promise<unknown[]> {
    const { meta, data } = parse(answerSchema, await ask(request));
    if (meta && meta.rc !== "ok") throw refusal(meta.msg);
    return data;
  }

  const sitePath = (path: string) =>
    `${NETWORK_APP}/api/s/${pathPart(site)}/${path}`;

  let officialSite: Promise<string> | undefined;

  /** The official API has its own ID for the site. */
  function officialPath(path: string): Promise<string> {
    officialSite ??= get(`${OFFICIAL}/sites`).then((body) => {
      const { data } = parse(officialSitesSchema, body);
      const found =
        data.find(({ internalReference }) => internalReference === site) ??
        data.find(({ name }) => name === site);
      if (found) return found.id;
      throw new ToolError(
        "not_found",
        `UniFi's official API has no site "${site}". Change it on the Connectors page.`,
      );
    });
    return officialSite.then(
      (id) => `${OFFICIAL}/sites/${pathPart(id)}/${path}`,
    );
  }

  return {
    site,

    sites: async () =>
      parse(
        z.array(recordSchema),
        await askNetworkApp({
          path: `${NETWORK_APP}/api/self/sites`,
          effect: "read",
        }),
      ),

    /** Everything at a path of the site, such as `stat/device`. */
    list: async (path: string): Promise<UnifiRecord[]> =>
      parse(
        z.array(recordSchema),
        await askNetworkApp({ path: sitePath(path), effect: "read" }),
      ),

    /** The newest log entries. This is a POST, but it only reads. */
    systemLog: async (category: LogCategory, limit: number) =>
      parse(
        z.array(recordSchema),
        await askNetworkApp({
          path: `${NETWORK_APP}/v2/api/site/${pathPart(site)}/system-log/${category}`,
          method: "POST",
          body: { pageNumber: 0, pageSize: limit },
          effect: "read",
        }),
      ),

    /** Tells a manager to do something: `stamgr` for clients, `devmgr` for devices. */
    async command(manager: "stamgr" | "devmgr", input: UnifiRecord) {
      await askNetworkApp({
        path: sitePath(`cmd/${manager}`),
        method: "POST",
        body: input,
        effect: "write",
      });
    },

    /** Paths are within the site. */
    official: {
      info: async () =>
        parse(
          z.object({ applicationVersion: z.string() }),
          await get(`${OFFICIAL}/info`),
        ),

      async list<Item extends z.ZodType>(
        path: string,
        item: Item,
      ): Promise<z.output<Item>[]> {
        const schema = z.object({
          data: z.array(item),
          totalCount: z.number(),
        });
        const base = await officialPath(path);
        const items: z.output<Item>[] = [];
        for (let page = 0; page < MAX_PAGES; page++) {
          const { data, totalCount } = parse(
            schema,
            await get(`${base}?offset=${items.length}&limit=${PAGE_SIZE}`),
          );
          items.push(...data);
          if (data.length === 0 || items.length >= totalCount) break;
        }
        return items;
      },

      /** How many there are, without fetching them. */
      async count(path: string): Promise<number> {
        const page = `${await officialPath(path)}?offset=0&limit=1`;
        return parse(z.object({ totalCount: z.number() }), await get(page))
          .totalCount;
      },

      async get<Body extends z.ZodType>(
        path: string,
        body: Body,
      ): Promise<z.output<Body>> {
        return parse(body, unwrap(await get(await officialPath(path))));
      },

      async post<Body extends z.ZodType>(
        path: string,
        input: UnifiRecord,
        body: Body,
      ): Promise<z.output<Body>> {
        const answer = await ask({
          path: await officialPath(path),
          method: "POST",
          body: input,
          effect: "write",
        });
        return parse(body, unwrap(answer), MAYBE_CHANGED);
      },

      async delete(path: string): Promise<void> {
        await ask({
          path: await officialPath(path),
          method: "DELETE",
          effect: "write",
        });
      },
    },
  };
}

function readJson({ bytes }: DeviceAnswer): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

function parse<Schema extends z.ZodType>(
  schema: Schema,
  body: unknown,
  caution = "",
): z.output<Schema> {
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  throw new ToolError(
    "upstream",
    `UniFi sent an unexpected answer.${caution}`,
    {
      cause: parsed.error,
    },
  );
}

/** Some versions put a single item in `data`, and others send it bare. */
function unwrap(body: unknown): unknown {
  const wrapped = z.object({ data: recordSchema }).safeParse(body);
  return wrapped.success ? wrapped.data.data : body;
}

/** The Network app names its reasons, such as api.err.NoSiteContext. */
function refusal(reason: string | undefined): ToolError {
  const known = /^api\.err\.\w+$/.test(reason ?? "") ? ` (${reason})` : "";
  return new ToolError("upstream", `UniFi refused${known}.`);
}

function refuse(
  status: number,
  body: unknown,
  effect: DeviceRequest["effect"],
): void {
  if (status >= 200 && status < 300) return;
  if (status === 401 || status === 403) {
    throw new ToolError("unauthorized", "UniFi rejected the API key.");
  }
  if (status === 404) {
    throw new ToolError(
      "not_found",
      "UniFi doesn't have that, or this version of it can't do that.",
    );
  }
  if (status === 429) {
    throw new ToolError(
      "rate_limited",
      "UniFi is limiting requests. Wait before trying again.",
    );
  }
  const { data } = z
    .object({ meta: z.object({ msg: z.string() }) })
    .safeParse(body);
  if (data) throw refusal(data.meta.msg);
  const caution = effect === "write" && status >= 500 ? MAYBE_CHANGED : "";
  throw new ToolError(
    "upstream",
    `UniFi answered with status ${status}.${caution}`,
  );
}
