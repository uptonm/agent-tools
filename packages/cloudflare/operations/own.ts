import type { CloudflareContext } from "../connect";
import type { Application } from "./access";
import { traceHost } from "./dns/answers";
import { recordReader } from "./dns/records";
import { isAtOrUnder, plainName } from "./names";
import { refuseOwn } from "./refuse-own";
import { eachZone, type Zone } from "./zones";

/**
 * What Agent Tools itself can't work without: whatever is behind the addresses
 * in `ownHosts`, and what setting up Home Connection made. Changing a DNS
 * record has a check of its own, in dns/change.ts.
 */

/** `nameOf` in home-box/names.ts gives these. */
const isNamedByUs = (name: string) => name.startsWith("agent-tools-home-");

export const ownHostsOf = async ({ ownHosts }: CloudflareContext) =>
  (await ownHosts()).map(plainName);

export const ownHostsIn = async (context: CloudflareContext, zone: Zone) =>
  (await ownHostsOf(context)).filter((host) => isAtOrUnder(host, zone.name));

/** The host in an address such as `www.example.com/admin`. */
export const hostOf = (address: string) =>
  plainName(address.split("/")[0] ?? "");

/** Whether an address, which may have stars in it, takes in this host. */
export function covers(address: string, host: string): boolean {
  const pattern = hostOf(address).replace(/[^a-z0-9]/g, (sign) =>
    sign === "*" ? ".*" : `\\${sign}`,
  );
  return new RegExp(`^${pattern}$`).test(host);
}

// Tunnels.

const TUNNEL_HOST = ".cfargotunnel.com";
export const tunnelHostOf = (id: string) => `${id}${TUNNEL_HOST}`;

/** Every DNS record that decides where a host leads. */
export async function traceRecords(
  { client }: CloudflareContext,
  hosts: readonly string[],
) {
  const zones = await Array.fromAsync(eachZone(client));
  const recordsOf = recordReader(client);
  const traced = new Map<string, Awaited<ReturnType<typeof traceHost>>>();
  for (const host of hosts) {
    traced.set(host, await traceHost(host, zones, recordsOf));
  }
  return traced;
}

/** Refuses any change to a tunnel that Agent Tools is reached through. */
export async function guardOwnTunnel(
  context: CloudflareContext,
  tunnel: { id: string; name: string },
  routes: readonly { hostname?: string | null | undefined }[],
): Promise<void> {
  const hosts = await ownHostsOf(context);
  const traced = await traceRecords(context, hosts);
  const target = tunnelHostOf(tunnel.id);
  const host =
    hosts.find((each) =>
      traced.get(each)?.some(({ content }) => content === target),
    ) ??
    hosts.find((each) =>
      routes.some(({ hostname }) => hostname && plainName(hostname) === each),
    );
  if (host || isNamedByUs(tunnel.name)) {
    throw refuseOwn(
      host ?? "Home Connection",
      `the tunnel ${tunnel.name} leads there`,
    );
  }
}

// Access.

/** These have an address too, but don't stand in front of it. */
const NO_LOCK = ["saas", "bookmark", "app_launcher", "warp", "dash_sso"];

export const addressesOf = ({ domain, destinations }: Application) => [
  ...new Set([
    ...(domain ? [domain] : []),
    ...(destinations ?? []).flatMap(({ uri }) => uri ?? []),
  ]),
];

const weightOf = (address: string) =>
  hostOf(address).includes("*")
    ? hostOf(address).replaceAll("*", "").length
    : Number.POSITIVE_INFINITY;

/** The applications that somebody who opens this host meets. The most exact address wins. */
export function locksOn(
  host: string,
  applications: readonly Application[],
): Application[] {
  const locks = applications
    .filter(({ type }) => !NO_LOCK.includes(type ?? ""))
    .flatMap((application) => {
      const weights = addressesOf(application)
        .filter((address) => covers(address, host))
        .map(weightOf);
      return weights.length > 0
        ? [{ application, weight: Math.max(...weights) }]
        : [];
    });
  const heaviest = Math.max(...locks.map(({ weight }) => weight));
  return locks
    .filter(({ weight }) => weight === heaviest)
    .map(({ application }) => application);
}

/** Refuses a change to an application in front of one of our own hosts, and one that would get there. */
export async function guardOwnLocks(
  context: CloudflareContext,
  now: readonly Application[],
  then: readonly Application[],
  changed: Pick<Application, "id" | "name">,
): Promise<void> {
  const why = `the Access application ${changed.name} decides who gets in there`;
  for (const host of await ownHostsOf(context)) {
    const [before, after] = [locksOn(host, now), locksOn(host, then)].map(
      (locks) => locks.map(({ id }) => id),
    );
    if (before?.includes(changed.id) || String(before) !== String(after)) {
      throw refuseOwn(host, why);
    }
  }
  if (isNamedByUs(changed.name)) throw refuseOwn("Home Connection", why);
}

/** Our own hosts, each with the policies that decide who gets in there. */
async function ownPolicies(
  context: CloudflareContext,
  applications: readonly Application[],
) {
  return (await ownHostsOf(context)).flatMap((host) =>
    locksOn(host, applications).flatMap(({ policies }) =>
      (policies ?? []).map((policy) => ({ host, policy })),
    ),
  );
}

export async function guardOwnPolicy(
  context: CloudflareContext,
  applications: readonly Application[],
  changed: { id: string; name?: string | null | undefined },
): Promise<void> {
  const why = `the Access policy ${changed.name ?? changed.id} decides who gets in there`;
  const own = await ownPolicies(context, applications);
  const found = own.find(({ policy }) => policy.id === changed.id);
  if (found) throw refuseOwn(found.host, why);
  if (isNamedByUs(changed.name ?? "")) throw refuseOwn("Home Connection", why);
}

/** Refuses to take away a service token that one of our own hosts may be opened with. */
export async function guardOwnToken(
  context: CloudflareContext,
  applications: readonly Application[],
  token: { id: string; name: string },
): Promise<void> {
  const why = `the service token ${token.name} may open it`;
  const own = await ownPolicies(context, applications);
  const found = own.find(({ policy }) =>
    [...(policy.include ?? []), ...(policy.require ?? [])].some(
      (rule) =>
        "any_valid_service_token" in rule ||
        // Nobody can tell from here who's in one of those.
        "group" in rule ||
        Object(rule.service_token).token_id === token.id,
    ),
  );
  if (found) throw refuseOwn(found.host, why);
  if (isNamedByUs(token.name)) throw refuseOwn("Home Connection", why);
}
