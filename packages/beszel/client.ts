import {
  askDevice,
  type Device,
  type DeviceAnswer,
  jsonIn,
  pathPart,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";
import { logIn, renew, userOf } from "./session";

const PAGE_SIZE = 500;
/** Stops a hub that never reaches its last page. */
const MAX_PAGES = 20;

export type BeszelSettings = Omit<Device, "label"> &
  (
    | { readonly token: string }
    /** Saved before only the token was. */
    | { readonly email: string; readonly password: string }
  );

interface Query {
  readonly limit: number;
  /** A PocketBase filter. Quote every value in it with `quote`. */
  readonly filter?: string;
  readonly sort?: string;
  readonly expand?: string;
}

export interface BeszelClient {
  /** Pages through a collection. Throws MissingCollection when the hub doesn't have it. */
  list<Record extends z.ZodType>(
    collection: string,
    schema: Record,
    query: Query,
  ): Promise<z.output<Record>[]>;
  count(collection: string, filter: string): Promise<number>;
  /** Reads one of the hub's own addresses. */
  read<Schema extends z.ZodType>(
    path: string,
    params: Record<string, string>,
    schema: Schema,
  ): Promise<z.output<Schema>>;
  /** Asks the hub for a change at one of its addresses. */
  send(
    method: "POST" | "DELETE",
    path: string,
    body: Record<string, unknown>,
  ): Promise<void>;
  /** Changes or deletes one record. */
  sendTo(
    method: "PATCH" | "DELETE",
    collection: string,
    id: string,
    body?: Record<string, unknown>,
  ): Promise<void>;
  /** The ID of the user it's signed in as. */
  userId(): Promise<string>;
}

export class MissingCollection extends ToolError {
  constructor(collection: string) {
    super("upstream", `This Beszel hub has no ${collection}.`);
  }
}

const pageSchema = z.object({
  totalItems: z.int(),
  totalPages: z.int(),
  items: z.array(z.unknown()),
});

const refusalSchema = z.object({
  message: z.string().catch(""),
  data: z.record(z.string(), z.object({ message: z.string() })).catch({}),
});

/** PocketBase says 404 for a record that this user may see and not change, too. */
function refusalOf(answer: DeviceAnswer): ToolError {
  const { status } = answer;
  if ([401, 403, 404].includes(status)) {
    return new ToolError(
      "unauthorized",
      "Beszel didn't let this user change that. Either its role there is read-only, or the hub is older than 0.18.",
    );
  }
  const { data } = refusalSchema.safeParse(jsonIn(answer));
  const reasons = Object.entries(data?.data ?? {}).map(
    ([field, { message }]) => `${field}: ${message}`,
  );
  const why = [
    data?.message,
    ...reasons,
    // Then it broke halfway, and didn't refuse.
    ...(status >= 500
      ? ["The change may have been made, so check before trying again."]
      : []),
  ]
    .filter(Boolean)
    .join(" ");
  return new ToolError(
    status === 400 ? "invalid_input" : "upstream",
    `Beszel refused the change (${status}). ${why}`.trim(),
  );
}

/** Quotes a value for a PocketBase filter. */
export function quote(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

/** The only file that talks to Beszel besides `session.ts`, which signs in. */
export function createBeszelClient(settings: BeszelSettings): BeszelClient {
  const { address, acceptSelfSigned } = settings;
  const device = { address, acceptSelfSigned, label: "Beszel" };
  let token: Promise<string> | undefined;

  /** Once for each client, and it lasts for days. A hub shows whoever isn't signed in empty lists, so this also finds that out. */
  const signIn = () => {
    token ??=
      "token" in settings
        ? renew(device, settings.token).then(({ accessToken }) => accessToken)
        : logIn(device, settings);
    return token;
  };

  async function get(path: string): Promise<DeviceAnswer> {
    const headers = { authorization: await signIn() };
    return askDevice(device, { path, headers, effect: "read" });
  }

  async function change(
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    body?: Record<string, unknown>,
  ): Promise<void> {
    const headers = { authorization: await signIn() };
    const request = { path, method, headers, body, effect: "write" } as const;
    const answer = await askDevice(device, request);
    if (answer.status < 200 || answer.status > 299) throw refusalOf(answer);
  }

  async function getPage(
    collection: string,
    params: Record<string, string | undefined>,
  ) {
    const search = new URLSearchParams();
    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined) search.set(name, value);
    }
    const answer = await get(
      `/api/collections/${collection}/records?${search}`,
    );
    if (answer.status === 404) throw new MissingCollection(collection);
    if (answer.status === 401 || answer.status === 403) {
      throw new ToolError(
        "unauthorized",
        `This Beszel user can't read ${collection}.`,
      );
    }
    if (answer.status !== 200) {
      throw new ToolError(
        "upstream",
        `Beszel returned ${answer.status} for ${collection}.`,
      );
    }
    const page = pageSchema.safeParse(jsonIn(answer));
    if (!page.success) throw unexpected(collection, page.error);
    return page.data;
  }

  return {
    async list(collection, schema, { limit, ...query }) {
      const records: unknown[] = [];
      const perPage = String(Math.min(limit, PAGE_SIZE));
      for (let page = 1; page <= MAX_PAGES; page++) {
        const { items, totalPages } = await getPage(collection, {
          page: String(page),
          perPage,
          ...query,
        });
        records.push(...items);
        if (records.length >= limit || page >= totalPages) break;
      }
      const parsed = z.array(schema).safeParse(records.slice(0, limit));
      if (!parsed.success) throw unexpected(collection, parsed.error);
      return parsed.data;
    },
    async count(collection, filter) {
      const { totalItems } = await getPage(collection, {
        page: "1",
        perPage: "1",
        fields: "id",
        filter,
      });
      return totalItems;
    },
    async read(path, params, schema) {
      const answer = await get(`${path}?${new URLSearchParams(params)}`);
      if (answer.status !== 200) {
        throw new ToolError(
          answer.status === 404 ? "not_found" : "upstream",
          `Beszel returned ${answer.status}. Its agent may not answer, or the hub has this turned off.`,
        );
      }
      const parsed = schema.safeParse(jsonIn(answer));
      if (!parsed.success) throw unexpected("answer", parsed.error);
      return parsed.data;
    },
    send: change,
    sendTo: (method, collection, id, body) =>
      change(
        method,
        `/api/collections/${collection}/records/${pathPart(id)}`,
        body,
      ),
    async userId() {
      const id = userOf(await signIn());
      if (id) return id;
      throw new ToolError("upstream", "Beszel didn't say who is signed in.");
    },
  };
}

function unexpected(collection: string, cause: z.ZodError): ToolError {
  return new ToolError(
    "upstream",
    `Beszel sent unexpected ${collection}. This was written for hub version 0.18.`,
    { cause },
  );
}
