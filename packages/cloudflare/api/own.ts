import {
  pathPart,
  type ToolContext,
  type ToolEffect,
} from "@agent-tools/internal";
import type { ApiRequest } from "@agent-tools/internal/api";
import { z } from "zod";
import { connect } from "../connect";
import { isAtOrUnder, plainName } from "../operations/names";
import { guardOwnTunnel } from "../operations/own";

const DNS = /^(\/zones\/[^/]+)\/dns_records(?:\/(.+))?$/;
const ZONE = /^(\/zones\/[^/]+)(?:\/|$)/;
const CLOUDFLARED = /^(\/accounts\/[^/]+\/cfd_tunnel\/([^/]+))(?:\/|$)/;
const TUNNEL =
  /^\/accounts\/[^/]+\/(?:zerotrust\/routes\/hostname|(?:cfd_tunnel|warp_connector|warp)\/[^/]+\/(?:configurations|hostnames))(?:\/|$)/;
const HOST_RESOURCE =
  /\/(?:configurations|hostnames\/[^/]+|routes\/hostname\/[^/]+)$/;
const WORKER_DOMAIN = /^\/accounts\/[^/]+\/workers\/domains\/[^/]+$/;

const hostOf = (value: string) => {
  const trimmed = value.trim();
  const address = URL.parse(
    /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
  );
  return plainName(address?.hostname ?? "");
};

const covers = (value: string, host: string) => {
  const name = hostOf(value);
  if (!name) return false;
  // A bare label in a request, such as "test", does not name a parent zone.
  if (
    isAtOrUnder(name, host) ||
    (name.includes(".") && isAtOrUnder(host, name))
  )
    return true;
  if (name.includes("*")) {
    const parts = name.split("*");
    const first = parts.shift() ?? "";
    const last = parts.pop() ?? "";
    if (!host.startsWith(first) || !host.endsWith(last)) return false;
    let cursor = first.length;
    for (const part of parts) {
      const at = host.indexOf(part, cursor);
      if (at < 0) return false;
      cursor = at + part.length;
    }
    return cursor <= host.length - last.length;
  }
  return false;
};

function stringsOf(value: unknown, into: string[]) {
  if (typeof value === "string") {
    into.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const each of value) stringsOf(each, into);
    return;
  }
  if (value && typeof value === "object") {
    for (const [name, each] of Object.entries(value)) {
      into.push(name);
      stringsOf(each, into);
    }
  }
}

function jsonOrText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function textsOf({ path, query, body, media }: ApiRequest): string[] {
  const texts = path.slice(1).split("/").map(decodeURIComponent);
  for (const [name, value] of query) {
    texts.push(name);
    stringsOf(jsonOrText(value), texts);
  }
  if (body && media === "application/x-www-form-urlencoded") {
    for (const [name, value] of new URLSearchParams(body)) {
      texts.push(name);
      stringsOf(jsonOrText(value), texts);
    }
  } else if (body) {
    stringsOf(jsonOrText(body), texts);
  }
  return texts;
}

const named = z.looseObject({ name: z.string().min(1) });
const hostname = z.object({ hostname: z.string().min(1) });
const recordName = z.object({ name: z.string().min(1).optional() });
const byId = recordName.extend({ id: z.string().min(1) });
const batch = z.object({
  deletes: z.array(byId).default([]),
  patches: z.array(byId).default([]),
  puts: z.array(byId).default([]),
  posts: z.array(recordName).default([]),
});
const tunnel = z.object({
  name: z.string(),
  config_src: z.string().nullish(),
});
const configuration = z
  .object({
    config: z
      .object({
        ingress: z
          .array(z.object({ hostname: z.string().nullish() }))
          .nullish(),
      })
      .nullish(),
  })
  .nullish();

function dnsChange(
  [, zone, suffix]: RegExpExecArray,
  body: ApiRequest["body"],
) {
  if (!zone) throw new Error("Missing DNS zone.");
  const lookups: string[] = [];
  let proposed: readonly { name?: string | undefined }[] = [];
  const values = body ? jsonOrText(body) : {};
  const records = `${zone}/dns_records`;
  if (suffix === "batch") {
    const { deletes, patches, puts, posts } = batch.parse(values);
    proposed = [...posts, ...patches, ...puts];
    const ids = new Set([...deletes, ...patches, ...puts].map(({ id }) => id));
    for (const id of ids) lookups.push(`${records}/${pathPart(id)}`);
  } else if (suffix === "scan" || suffix === "scan/review") {
    lookups.push(zone);
  } else if (!suffix || (!suffix.includes("/") && suffix !== "export")) {
    if (suffix) lookups.push(`${records}/${suffix}`);
    proposed = [recordName.parse(values)];
  }
  const names = proposed.flatMap(({ name }) =>
    name === undefined ? [] : [plainName(name)],
  );
  return { zone, lookups, names };
}

/** Refuse changes that touch our own hosts or use names outside their DNS zone. */
export async function own(
  request: ApiRequest,
  context: ToolContext,
  effect?: ToolEffect,
): Promise<boolean> {
  const { method, path, body } = request;
  const dns = DNS.exec(path);
  const cloudflared = CLOUDFLARED.exec(path);
  const tunnelAddress = TUNNEL.test(path);
  const changes =
    effect === undefined
      ? method !== "GET" && method !== "HEAD"
      : effect !== "read";
  const zonePath = changes && !dns ? ZONE.exec(path)?.[1] : undefined;
  if (!changes && !dns && !tunnelAddress && !cloudflared) return false;
  if (!context.ownHosts) return true;
  try {
    const hosts = (await context.ownHosts()).map(plainName);
    const hits = (texts: string[]) =>
      hosts.some((host) => texts.some((text) => covers(text, host)));
    const texts = textsOf(request);
    if (hits(texts)) return true;
    if (!changes) return false;

    if (zonePath) {
      const { client } = await connect(context);
      const { name } = await client.get(zonePath, named);
      return hits([name]);
    }

    if (cloudflared) {
      const [, tunnelPath, id] = cloudflared;
      if (!tunnelPath || !id) return true;
      const connection = await connect(context);
      const saved = await connection.client.get(tunnelPath, tunnel);
      const routes =
        saved.config_src === "local"
          ? []
          : ((
              await connection.client.get(
                `${tunnelPath}/configurations`,
                configuration,
              )
            )?.config?.ingress ?? []);
      if (routes.some(({ hostname }) => hostname && hits([hostname])))
        return true;
      await guardOwnTunnel(connection, { id, name: saved.name }, routes);
      return false;
    }

    if (dns) {
      const { zone, lookups, names } = dnsChange(dns, body);
      if (!lookups.length && !names.length) return false;
      const { client } = await connect(context);
      for (const address of lookups) {
        const current: string[] = [];
        stringsOf(await client.get(address, named), current);
        if (hits(current)) return true;
      }
      if (!names.length) return false;
      const { name } = await client.get(zone, named);
      return names.some((each) => !isAtOrUnder(each, plainName(name)));
    }
    if (
      (tunnelAddress && HOST_RESOURCE.test(path)) ||
      WORKER_DOMAIN.test(path)
    ) {
      const { client } = await connect(context);
      const current: string[] = [];
      const schema = path.endsWith("/configurations")
        ? z.looseObject({ tunnel_id: z.string().min(1) })
        : hostname;
      stringsOf(await client.get(path, schema), current);
      return hits(current);
    }
    return false;
  } catch {
    return true;
  }
}
