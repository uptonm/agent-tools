import { pathPart, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { CloudflareClient } from "../client";
import { deleteRecord, readAllRecords } from "../operations/dns/records";
import { NOWHERE, SERVE, tunnelHost } from "./build";
import { nameOf, type Setup } from "./names";

const namedSchema = z.object({
  id: z.string().min(1),
  name: z.string().nullish(),
});
const tunnelSchema = namedSchema.extend({
  /** Cloudflare still shows a tunnel that was deleted. */
  deleted_at: z.string().nullish(),
});
const applicationSchema = namedSchema.extend({
  domain: z.string().nullish(),
  destinations: z.array(z.object({ uri: z.string().nullish() })).nullish(),
  policies: z.array(z.looseObject({ name: z.string().nullish() })).nullish(),
});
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

/** A `cloudflared` that still runs connects again within a second or two. */
const TRIES = 6;
const BETWEEN_TRIES_MS = 1_000;

/** For what may be gone already. */
const unlessGone = <Result>(found: Promise<Result>) =>
  found.catch((error) => {
    if (error instanceof ToolError && error.code === "not_found") {
      return undefined;
    }
    throw error;
  });

const keep = (what: string) =>
  new ToolError(
    "invalid_input",
    `Nothing was deleted, because ${what} That wasn't so when the setup made it. Change that first. Or forget the setup on the Home Connection page, and delete its things in Cloudflare's dashboard yourself.`,
  );

/**
 * Deletes what one run of the setup made, and nothing else. Things are known by
 * the ID that was noted, or by the run's random name when it died before it
 * could note one. Never by address. Refuses when somebody has built something
 * else on them since. Whatever is gone already is fine.
 *
 * In reverse order, and it stops at the first failure: the lock may only go once
 * nothing is behind the address any more.
 */
export async function remove(
  client: CloudflareClient,
  { tag, hostname, accountId, zoneId, ids }: Setup,
): Promise<void> {
  const zone = { id: zoneId };
  const account = `/accounts/${pathPart(accountId)}`;
  const name = nameOf(tag);
  const find = async <Schema extends typeof namedSchema>(
    id: string | undefined,
    path: string,
    schema: Schema,
    query = {},
  ) => {
    const list = `${account}/${path}`;
    if (id) return unlessGone(client.get(`${list}/${pathPart(id)}`, schema));
    const all = await Array.fromAsync(
      client.each(list, { name, ...query }, schema),
    );
    return all.find((each) => each.name === name);
  };

  // Look at everything first.
  const records = await readAllRecords(client, zone);
  const found = await find(ids.tunnel, "cfd_tunnel", tunnelSchema, {
    is_deleted: "false",
  });
  const tunnel = found?.deleted_at ? undefined : found;
  const application = await find(
    ids.application,
    "access/apps",
    applicationSchema,
  );
  const token = await find(ids.token, "access/service_tokens", namedSchema);

  const target = tunnelHost(tunnel?.id ?? ids.tunnel ?? "");
  const record = records.find(({ id, comment }) =>
    ids.record ? id === ids.record : comment === name,
  );
  const isReplaced =
    // Without a record of ours, nobody put that there because of our lock.
    (ids.record || record) &&
    application &&
    records.some((each) => each.name === hostname && each !== record);
  const isChanged =
    record && (record.name !== hostname || record.content !== target);
  if (isReplaced || isChanged) {
    throw keep(`the DNS record for ${hostname} was changed.`);
  }
  const guest = records.find(
    (each) => each !== record && each.content === target,
  );
  if (guest) throw keep(`${guest.name} leads to the setup's tunnel too.`);

  const tunnelPath = tunnel && `cfd_tunnel/${pathPart(tunnel.id)}`;
  const saved = tunnelPath
    ? await unlessGone(
        client.get(
          `${account}/${tunnelPath}/configurations`,
          configurationSchema,
        ),
      )
    : undefined;
  for (const route of saved?.config?.ingress ?? []) {
    if (route.hostname && route.hostname !== hostname) {
      throw keep(`the setup's tunnel has a route for ${route.hostname}.`);
    }
    if (!route.hostname && route.service !== NOWHERE) {
      throw keep("the setup's tunnel has a route for every other address.");
    }
    if (route.hostname && (route.service !== SERVE || route.path)) {
      throw keep("the setup's tunnel leads to something else too.");
    }
  }

  const locks = [
    { uri: application?.domain ?? hostname },
    ...(application?.destinations ?? []),
  ];
  for (const { uri } of locks) {
    if (uri?.replace(/\/\*?$/, "") === hostname) continue;
    // One in a private network has no `uri`.
    const what = uri ?? "a private address";
    throw keep(`the setup's application locks ${what} too.`);
  }
  if (application?.policies?.some((policy) => policy.name !== name)) {
    throw keep("the setup's application has another policy.");
  }
  if (token) {
    // Cloudflare's docs don't say that it keeps one that's in use. A rule group
    // that has it isn't looked at: that would take one more permission.
    const all = client.each(`${account}/access/apps`, {}, applicationSchema);
    for await (const { id, name: other, policies } of all) {
      if (id === application?.id) continue;
      if (!JSON.stringify(policies ?? []).includes(token.id)) continue;
      throw keep(`the application ${other ?? id} uses its service token too.`);
    }
  }

  const erase = (path: string) =>
    client.change("DELETE", `${account}/${path}`, undefined, z.unknown());
  if (record) await deleteRecord(client, zone, record.id);
  if (tunnelPath) await eraseTunnel(erase, tunnelPath);
  if (application) await erase(`access/apps/${pathPart(application.id)}`);
  if (token) await erase(`access/service_tokens/${pathPart(token.id)}`);
}

/** Cloudflare keeps a tunnel that something is connected to. */
async function eraseTunnel(
  erase: (path: string) => Promise<unknown>,
  path: string,
): Promise<void> {
  for (let left = TRIES; ; left--) {
    await erase(`${path}/connections`);
    try {
      await erase(path);
      return;
    } catch (error) {
      const isRefusal =
        error instanceof ToolError && error.code === "invalid_input";
      if (!isRefusal || left === 1) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, BETWEEN_TRIES_MS));
  }
}
