import { pathPart } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareContext } from "../connect";
import { eachZone } from "./zones";

/** Workers and storage. Only what's there: no code, no variables and no files. */

const scriptSchema = z.object({
  id: z.string(),
  created_on: z.string().nullish(),
  modified_on: z.string().nullish(),
});
const domainSchema = z.object({ hostname: z.string(), service: z.string() });
const routeSchema = z.object({
  pattern: z.string(),
  script: z.string().nullish(),
});

/** Every Worker, with the addresses that it answers at. */
export async function listWorkers({
  client: anyClient,
  account,
}: CloudflareContext) {
  const { id } = await account();
  const client = anyClient.needing("workers-scripts.metadata_read");
  const path = `/accounts/${pathPart(id)}/workers`;
  const zones = (await Array.fromAsync(eachZone(client))).filter(
    (zone) => zone.account.id === id,
  );
  const [scripts, domains, ...routes] = await Promise.all([
    client.get(`${path}/scripts`, z.array(scriptSchema)),
    client.get(`${path}/domains`, z.array(domainSchema).nullable()),
    ...zones.map((zone) =>
      client.get(
        `/zones/${pathPart(zone.id)}/workers/routes`,
        z.array(routeSchema).nullable(),
      ),
    ),
  ]);
  const found = routes.flatMap((each) => each ?? []);
  return {
    workers: scripts.map((script) => ({
      name: script.id,
      createdAt: script.created_on ?? null,
      changedAt: script.modified_on ?? null,
      domains: (domains ?? [])
        .filter(({ service }) => service === script.id)
        .map(({ hostname }) => hostname),
      routes: found
        .filter((route) => route.script === script.id)
        .map(({ pattern }) => pattern),
    })),
  };
}

const bucketsSchema = z.object({
  buckets: z.array(
    z.object({
      name: z.string(),
      location: z.string().nullish(),
      storage_class: z.string().nullish(),
      creation_date: z.string().nullish(),
    }),
  ),
});
/** As many as Cloudflare gives at once. */
const MOST_BUCKETS = 1_000;

export async function listBuckets({ client, account }: CloudflareContext) {
  const { id } = await account();
  const { buckets } = await client
    .needing("workers-r2.read")
    .get(
      `/accounts/${pathPart(id)}/r2/buckets?per_page=${MOST_BUCKETS}`,
      bucketsSchema,
    );
  return {
    buckets: buckets.map((each) => ({
      name: each.name,
      location: each.location ?? null,
      storageClass: each.storage_class ?? null,
      createdAt: each.creation_date ?? null,
    })),
    hasMore: buckets.length === MOST_BUCKETS,
  };
}
