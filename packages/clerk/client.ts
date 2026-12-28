import { requestJson, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { type Call, groupId, route, userId } from "./calls";

const account = z.object({ email_address: z.string() });
const user = z.object({
  id: userId,
  first_name: z.string().nullable(),
  last_name: z.string().nullable(),
  email_addresses: z.array(account),
  external_accounts: z.array(account.extend({ provider: z.string() })),
  saml_accounts: z.array(account),
  enterprise_accounts: z.array(account),
  password_enabled: z.boolean(),
  two_factor_enabled: z.boolean(),
  created_at: z.number(),
  last_sign_in_at: z.number().nullable(),
});
export type User = z.output<typeof user>;
const cursor = z.object({
  retention_floor: z.number(),
  searched_from: z.number(),
  searched_to: z.number(),
  next_page_status: z.enum(["true", "false", "unknown"]),
  starting_after: z.string().nullish(),
});
const kind = z.enum(["sign_in", "sign_up"]);
export const outcome = z.enum(["completed", "failed", "abandoned"]);
const group = z.object({
  group_id: groupId,
  group_type: kind,
  started_at: z.number(),
  status: outcome.nullable(),
  event_count: z.number(),
});
const event = z.object({
  id: z.uuid(),
  event_time: z.int(),
  type: z.string().regex(/^[a-z][a-z_.0-9]*$/),
  group_id: groupId,
  group_type: kind,
});
const detail = event.extend({ payload: z.record(z.string(), z.unknown()) });
const count = z.object({ total_count: z.int().nonnegative() });

export async function developmentClient(key: string) {
  if (!/^sk_test_[A-Za-z0-9_-]+$/.test(key))
    throw new ToolError("invalid_input", "Use a Clerk Development secret key.");
  async function ask<S extends z.ZodType>(
    call: Call,
    response: S,
    id?: string,
    query?: URLSearchParams,
  ) {
    const path = route(call, id);
    return requestJson({
      url: `https://api.clerk.com/v1${path}${query?.size ? `?${query}` : ""}`,
      headers: {
        authorization: `Bearer ${key}`,
        "Clerk-API-Version": "2026-11-18",
      },
      redirect: "error",
      ...(call === "remove"
        ? ({ effect: "write", method: "DELETE" } as const)
        : ({ effect: "read" } as const)),
      response,
      explain: (_, status) =>
        status === 404
          ? new ToolError("not_found", "Clerk could not find that record.")
          : undefined,
    });
  }
  const instance = await ask(
    "instance",
    z.object({ environment_type: z.string() }),
  );
  if (instance.environment_type !== "development")
    throw new ToolError("not_allowed", "Clerk did not confirm Development.");
  return {
    domains: () =>
      ask(
        "domains",
        z.object({
          data: z.array(
            z.object({ name: z.string(), is_satellite: z.boolean() }),
          ),
        }),
      ),
    count: (query?: URLSearchParams) => ask("count", count, undefined, query),
    users: (query: URLSearchParams) =>
      ask("users", z.array(user), undefined, query),
    async user(id: string) {
      const result = await ask("user", user, id);
      if (result.id !== id)
        throw new ToolError("upstream", "Clerk returned another user.");
      return result;
    },
    remove: (id: string) =>
      ask(
        "remove",
        z.object({ id: z.literal(id), deleted: z.literal(true) }),
        id,
      ),
    logs: (query: URLSearchParams) =>
      ask("logs", z.object({ data: z.array(group), cursor }), undefined, query),
    events: (id: string, query: URLSearchParams) =>
      ask("events", z.object({ data: z.array(event), cursor }), id, query),
    detail: (id: string) => ask("detail", detail, id),
  };
}
