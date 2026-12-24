import { z } from "zod";
import { takeItems } from "../client";
import type { CloudflareContext } from "../connect";
import { accessPath } from "./access";

const loginSchema = z.object({
  created_at: z.string().nullish(),
  action: z.string().nullish(),
  allowed: z.boolean().nullish(),
  app_domain: z.string().nullish(),
  user_email: z.string().nullish(),
  ip_address: z.string().nullish(),
  /** How they signed in, such as `onetimepin`. */
  connection: z.string().nullish(),
});

/** Who tried to get past Access, newest first. */
export async function listLogins(
  { client, account }: CloudflareContext,
  limit: number,
) {
  const { items, hasMore } = await takeItems(
    client
      .needing("access-audit-log.read")
      .each(
        accessPath(await account(), "logs/access_requests"),
        { direction: "desc" },
        loginSchema,
      ),
    limit,
  );
  const logins = items.map((each) => ({
    at: each.created_at ?? null,
    action: each.action ?? null,
    gotIn: each.allowed ?? null,
    email: each.user_email ?? null,
    address: each.app_domain ?? null,
    ip: each.ip_address ?? null,
    signedInWith: each.connection ?? null,
  }));
  return { logins, hasMore };
}
