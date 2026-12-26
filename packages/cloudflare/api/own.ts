import { pathPart, type ToolContext } from "@agent-tools/internal";
import type { ApiRequest } from "@agent-tools/internal/api";
import { z } from "zod";
import { connect } from "../connect";
import { isAtOrUnder, plainName } from "../operations/names";
import { guardOwnTunnel } from "../operations/own";

const DNS = /^(\/zones\/[^/]+)\/dns_records(?:\/(.+))?$/;
const ZONE = /^(\/zones\/[^/]+)(?:\/|$)/;
const SITE_DOMAIN =
  /^\/accounts\/[^/]+\/(?:workers\/domains|pages\/projects\/[^/]+\/domains)(?:\/|$)/;
const CLOUDFLARED = /^(\/accounts\/[^/]+\/cfd_tunnel\/([^/]+))(?:\/|$)/;
const TUNNEL =
  /^\/accounts\/[^/]+\/(?:zerotrust\/routes\/hostname|(?:cfd_tunnel|warp_connector|warp)\/[^/]+\/(?:configurations|hostnames))(?:\/|$)/;
const HOST_RESOURCE =
  /\/(?:configurations|hostnames\/[^/]+|routes\/hostname\/[^/]+)$/;
const WORKER_DOMAIN = /\/workers\/domains\/[^/]+$/;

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
  if (name.includes("*")) {
    const pattern = name.replace(/[^a-z0-9]/g, (sign) =>
      sign === "*" ? ".*" : `\\${sign}`,
    );
    return new RegExp(`^${pattern}$`).test(host);
  }
  return isAtOrUnder(host, name) || isAtOrUnder(name, host) || name === host;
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
    for (const each of Object.values(value)) stringsOf(each, into);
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
  for (const value of query.values()) stringsOf(jsonOrText(value), texts);
  if (body && media === "application/x-www-form-urlencoded") {
    texts.push(...new URLSearchParams(body).values());
  } else if (body) {
    stringsOf(jsonOrText(body), texts);
  }
  return texts;
}

const named = z.looseObject({ name: z.string().min(1) });
const hostname = z.object({ hostname: z.string().min(1) });
const byId = z.array(z.object({ id: z.string().min(1) })).optional();
const batch = z.object({ deletes: byId, patches: byId, puts: byId });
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

function dnsLookups(
  [, zone, suffix]: RegExpExecArray,
  body: ApiRequest["body"],
  names: string[],
) {
  if (!zone) throw new Error("Missing DNS zone.");
  const lookups = [];
  if (suffix === "scan" || suffix === "scan/review" || names.includes("@"))
    lookups.push([zone, named] as const);
  const records = `${zone}/dns_records`;
  if (suffix === "batch") {
    const { deletes, patches, puts } = batch.parse(
      body ? jsonOrText(body) : {},
    );
    const ids = new Set(
      [...(deletes ?? []), ...(patches ?? []), ...(puts ?? [])].map(
        ({ id }) => id,
      ),
    );
    for (const id of ids)
      lookups.push([`${records}/${pathPart(id)}`, named] as const);
  } else if (
    suffix &&
    !suffix.includes("/") &&
    suffix !== "export" &&
    suffix !== "scan"
  ) {
    lookups.push([`${records}/${suffix}`, named] as const);
  }
  return lookups;
}

/** True when this call would name a DNS record or a tunnel address of our own hosts. */
export async function own(
  request: ApiRequest,
  context: ToolContext,
): Promise<boolean> {
  const { method, path, body } = request;
  const dns = DNS.exec(path);
  const cloudflared = CLOUDFLARED.exec(path);
  const tunnelAddress = TUNNEL.test(path);
  const changes = method !== "GET" && method !== "HEAD";
  const zonePath = changes && !dns ? ZONE.exec(path)?.[1] : undefined;
  const siteDomain = changes && SITE_DOMAIN.test(path);
  if (!dns && !tunnelAddress && !cloudflared && !zonePath && !siteDomain)
    return false;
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

    const lookups = dns
      ? dnsLookups(dns, body, texts)
      : HOST_RESOURCE.test(path) || WORKER_DOMAIN.test(path)
        ? [
            [
              path,
              path.endsWith("/configurations")
                ? z.looseObject({ tunnel_id: z.string().min(1) })
                : hostname,
            ] as const,
          ]
        : [];
    if (lookups.length === 0) return false;
    const { client } = await connect(context);
    for (const [address, schema] of lookups) {
      const current: string[] = [];
      stringsOf(await client.get(address, schema), current);
      if (hits(current)) return true;
    }
    return false;
  } catch {
    return true;
  }
}
