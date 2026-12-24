import { z } from "zod";
import type { GoogleClient } from "../../client";

const aboutSchema = z.object({
  user: z.object({ emailAddress: z.string().optional() }).default({}),
  storageQuota: z
    .object({ limit: z.string().optional(), usage: z.string().optional() })
    .default({}),
});

export async function getStorage(client: GoogleClient) {
  const { user, storageQuota } = await client.json(
    { path: ["about"], query: { fields: "user,storageQuota" } },
    aboutSchema,
  );
  return {
    user: user.emailAddress,
    storageUsage: storageQuota.usage,
    /** Missing when the account has no limit. */
    storageLimit: storageQuota.limit,
  };
}
