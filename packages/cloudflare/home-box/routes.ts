import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareClient } from "../client";

const configurationSchema = z
  .object({
    config: z
      .object({
        ingress: z
          .array(
            z.object({
              hostname: z.string().nullish(),
              service: z.string().nullish(),
              path: z.string().nullish(),
            }),
          )
          .nullish(),
      })
      .nullish(),
  })
  .nullish();

/** For what may be gone already. */
export const unlessGone = <Result>(found: Promise<Result>) =>
  found.catch((error) => {
    if (error instanceof ToolError && error.code === "not_found") {
      return undefined;
    }
    throw error;
  });

/** Where a tunnel leads, as far as that's set at Cloudflare. */
export async function routesOf(
  client: CloudflareClient,
  accountId: string,
  tunnelId: string,
) {
  const path = `/accounts/${pathPart(accountId)}/cfd_tunnel/${pathPart(tunnelId)}/configurations`;
  const saved = await unlessGone(client.get(path, configurationSchema));
  return saved?.config?.ingress ?? [];
}
