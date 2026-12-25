import type { ToolContext } from "@agent-tools/internal";
import type { ApiRequest } from "@agent-tools/internal/api";
import { isAtOrUnder, plainName } from "../operations/names";

const DNS = /\/dns_records(?:\/|$)/;
const TUNNEL =
  /\/(?:cfd_tunnel|warp_connector)\/[^/]+\/(?:configurations|hostnames)(?:\/|$)/;

const hostOf = (value: string) => {
  const trimmed = value.trim();
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed))
      return plainName(new URL(trimmed).hostname);
  } catch {
    /* A name, not an address. */
  }
  return plainName(trimmed.split("/")[0] ?? "");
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

function textsOf({ path, query, body }: ApiRequest): string[] {
  const texts = [path, ...query.values()];
  if (!body) return texts;
  try {
    stringsOf(JSON.parse(body), texts);
  } catch {
    texts.push(body);
  }
  return texts;
}

/** True when this call would name a DNS record or a tunnel address of our own hosts. */
export async function own(
  request: ApiRequest,
  context: ToolContext,
): Promise<boolean> {
  if (!DNS.test(request.path) && !TUNNEL.test(request.path)) return false;
  if (!context.ownHosts) return true;
  let hosts: readonly string[];
  try {
    hosts = (await context.ownHosts()).map(plainName);
  } catch {
    return true;
  }
  const texts = textsOf(request);
  return hosts.some((host) => texts.some((text) => covers(text, host)));
}
