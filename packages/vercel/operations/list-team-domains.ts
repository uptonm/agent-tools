import { z } from "zod";
import type { VercelClient } from "../client";
import { eachItem, pageSize, paginationSchema, takeItems } from "./pages";
import { timestampSchema } from "./timestamp";

const pageSchema = z.object({
  domains: z.array(
    z.object({
      name: z.string(),
      verified: z.boolean(),
      serviceType: z.string().nullish().default(null),
      createdAt: timestampSchema,
      expiresAt: timestampSchema,
    }),
  ),
  pagination: paginationSchema,
});

/** The domains registered with, or moved to, the team itself. */
export async function listTeamDomains(client: VercelClient, limit: number) {
  const all = eachItem(async (until) => {
    const query = { limit: pageSize(limit), until };
    const page = await client.get("/v5/domains", query, pageSchema);
    return { items: page.domains, pagination: page.pagination };
  });
  const { items, hasMore } = await takeItems(all, limit);
  return { domains: items, hasMore };
}
