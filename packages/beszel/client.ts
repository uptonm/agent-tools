import {
  askDevice,
  type Device,
  type DeviceAnswer,
  type DeviceRequest,
  ToolError,
} from "@agent-tools/internal";
import { z } from "zod";

const PAGE_SIZE = 500;
/** Stops a hub that never reaches its last page. */
const MAX_PAGES = 20;

export interface BeszelSettings extends Omit<Device, "label"> {
  readonly email: string;
  readonly password: string;
}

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
}

export class MissingCollection extends ToolError {
  constructor(collection: string) {
    super("upstream", `This Beszel hub has no ${collection}.`);
  }
}

const loginSchema = z.object({ token: z.string().min(1) });
const refusalSchema = z.object({ message: z.string() });

const pageSchema = z.object({
  totalItems: z.int(),
  totalPages: z.int(),
  items: z.array(z.unknown()),
});

/** Quotes a value for a PocketBase filter. */
export function quote(value: string): string {
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

function jsonOf({ bytes }: DeviceAnswer): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

/** The only file that talks to Beszel, whose hub is a PocketBase server. */
export function createBeszelClient(settings: BeszelSettings): BeszelClient {
  const { email, password, ...rest } = settings;
  const device = { ...rest, label: "Beszel" };
  let token: string | undefined;

  const send = (request: Omit<DeviceRequest, "effect">) =>
    askDevice(device, { ...request, effect: "read" });

  async function logIn(): Promise<string> {
    const answer = await send({
      path: "/api/collections/users/auth-with-password",
      method: "POST",
      body: { identity: email, password },
    });
    const body = jsonOf(answer);
    if ([400, 401, 403].includes(answer.status)) {
      const { data: refusal } = refusalSchema.safeParse(body);
      throw new ToolError(
        "unauthorized",
        /password authentication/i.test(refusal?.message ?? "")
          ? "This Beszel hub has password sign-in turned off, and there is no other way in."
          : "Beszel rejected the email and password.",
      );
    }
    const login = loginSchema.safeParse(body);
    if (answer.status !== 200 || !login.success) {
      throw new ToolError(
        "upstream",
        `Beszel's sign-in returned ${answer.status} without a token.`,
      );
    }
    return login.data.token;
  }

  async function get(path: string): Promise<DeviceAnswer> {
    const attempt = async () => {
      token ??= await logIn();
      return send({ path, headers: { authorization: token } });
    };
    const answer = await attempt();
    if (answer.status !== 401) return answer;
    token = undefined;
    return attempt();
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
    const page = pageSchema.safeParse(jsonOf(answer));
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
  };
}

function unexpected(collection: string, cause: z.ZodError): ToolError {
  return new ToolError(
    "upstream",
    `Beszel sent unexpected ${collection}. This was written for hub version 0.18.`,
    { cause },
  );
}
