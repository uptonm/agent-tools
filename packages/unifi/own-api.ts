import { pathPart, sendApiAtHome, ToolError } from "@agent-tools/internal";
import { z } from "zod";
import { isNetwork } from "./client";
import { ipToNumber, isInSubnet } from "./operations/collections/ip";
import { normalizeMac } from "./operations/find-one";
import { touchesOwnTraffic } from "./operations/firewall-policies/own-traffic";
import {
  policySchema,
  type Site,
} from "./operations/firewall-policies/policies";
import { isOwn } from "./operations/own-machine";

interface Ask {
  readonly method: string;
  readonly path: string;
  readonly query: string;
  readonly body?: string;
  readonly effect: "read" | "write";
}

const id = z.string().min(1);
const ip = z.union([z.ipv4(), z.ipv6()]);
const mac = z.string().refine((value) => normalizeMac(value) !== null);
const clients = z.discriminatedUnion("type", [
  z.object({
    id,
    type: z.enum(["WIRED", "WIRELESS"]),
    macAddress: mac,
    ipAddress: ip.nullish(),
    uplinkDeviceId: id,
    access: z.object({ type: z.enum(["DEFAULT", "GUEST"]) }),
  }),
  z.object({ id, type: z.enum(["VPN", "TELEPORT"]), ipAddress: ip }),
]);
type Client = z.output<typeof clients>;

const device = z.object({
  id,
  ipAddress: ip,
  macAddress: mac,
  uplink: z.object({ deviceId: id }).nullish(),
});
const network = z.object({
  id: id.optional(),
  management: z.enum(["GATEWAY", "SWITCH", "UNMANAGED"]),
  ipv6Configuration: z.unknown().optional(),
  ipv4Configuration: z
    .object({
      hostIpAddress: z.ipv4(),
      prefixLength: z.number().int().min(8).max(30),
      additionalHostIpSubnets: z.array(z.cidrv4()).nullish(),
    })
    .optional(),
});
const zone = z.object({ id, name: id, networkIds: z.array(id) });
const acl = z.object({ id: id.optional(), enabled: z.boolean() });
const patch = z.strictObject({
  loggingEnabled: z.boolean().optional(),
  reportFlowEnabled: z.boolean().optional(),
});

const unreadable = () =>
  new ToolError(
    "not_allowed",
    "UniFi did not give enough information to check whether this change could cut off the machine at home.",
  );
const json = (text: string | undefined): unknown => {
  try {
    return JSON.parse(text ?? "");
  } catch {
    throw unreadable();
  }
};
function checked<T extends z.ZodType>(schema: T, raw: unknown): z.output<T> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw unreadable();
  return parsed.data;
}

function reader(saved: Record<string, string>, site: string) {
  const { apiKey, address = "", acceptSelfSigned } = saved;
  const deadline = AbortSignal.timeout(10_000);
  async function get<T extends z.ZodType>(
    route: string,
    schema: T,
    query = "",
  ) {
    if (!apiKey) throw unreadable();
    const path = `/v1/sites/${pathPart(site)}/${route}`;
    const answer = await sendApiAtHome(
      { label: "UniFi", address, acceptSelfSigned },
      isNetwork,
      { method: "GET", path, query, effect: "read" },
      `/proxy/network/integration${path}`,
      { "x-api-key": apiKey },
      deadline,
    );
    if (answer.status !== 200 || answer.cut) throw unreadable();
    return checked(schema, json(Buffer.from(answer.body, "base64").toString()));
  }
  return {
    get,
    async list<T extends z.ZodType>(route: string, item: T) {
      const page = await get(
        route,
        z.object({
          offset: z.literal(0),
          count: z.number().int().nonnegative(),
          limit: z.number().int().positive(),
          totalCount: z.number().int().nonnegative(),
          data: z.array(item),
        }),
        "offset=0&limit=200",
      );
      if (
        page.data.length !== page.count ||
        page.count !== page.totalCount ||
        page.count > page.limit
      ) {
        throw unreadable();
      }
      return page.data;
    },
  };
}
type Reader = ReturnType<typeof reader>;
const networks = z.object({ id, name: id });

async function networkDetails(read: Reader, id: string) {
  const found = await read.get(`networks/${pathPart(id)}`, network);
  if (found.id !== id) throw unreadable();
  return found;
}

function ownClient(ownAddresses: readonly string[], client: Client) {
  const own = (value: string) => isOwn({ ownAddresses }, value);
  return (
    (client.ipAddress != null && own(client.ipAddress)) ||
    ("macAddress" in client && own(client.macAddress))
  );
}

/** An unmanaged network has no documented address range. */
function ranges(config: z.output<typeof network>) {
  const ipv4 = config.ipv4Configuration;
  if (!ipv4 || config.management === "UNMANAGED") throw unreadable();
  return [
    `${ipv4.hostIpAddress}/${ipv4.prefixLength}`,
    ...(ipv4.additionalHostIpSubnets ?? []),
  ];
}

function localIps(own: readonly Client[]) {
  return own.map(({ ipAddress }) => {
    if (!ipAddress || ipToNumber(ipAddress) === null) throw unreadable();
    return ipAddress;
  });
}

async function uplinkDevices(
  read: Reader,
  own: readonly Client[],
  consoleHost: string | undefined,
) {
  const nodes = new Map<string, z.output<typeof device>>();
  for (const connection of own) {
    if (!("uplinkDeviceId" in connection)) throw unreadable();
    const seen = new Set<string>();
    let upstream: string | undefined = connection.uplinkDeviceId;
    while (upstream) {
      if (seen.has(upstream)) throw unreadable();
      seen.add(upstream);
      const node: z.output<typeof device> =
        nodes.get(upstream) ??
        (await read.get(`devices/${pathPart(upstream)}`, device));
      if (node.id !== upstream) throw unreadable();
      nodes.set(upstream, node);
      upstream = node.uplink?.deviceId;
      if (!upstream && node.ipAddress !== consoleHost) {
        // The Network app and the gateway can run on different devices.
        const [clientIp] = localIps([connection]);
        const managed = await read.list(
          "networks",
          networks.extend({
            management: network.shape.management,
          }),
        );
        const gateways = await Promise.all(
          managed
            .filter(({ management }) => management === "GATEWAY")
            .map(({ id }) => networkDetails(read, id)),
        );
        if (
          !gateways.some(
            (gateway) =>
              gateway.ipv4Configuration?.hostIpAddress === node.ipAddress &&
              ranges(gateway).some((range) =>
                isInSubnet(clientIp ?? "", range),
              ),
          )
        )
          throw unreadable();
      }
    }
  }
  return [...nodes.values()];
}

async function onUplink(
  read: Reader,
  own: readonly Client[],
  target: string,
  ownAddresses: readonly string[],
  consoleHost: string | undefined,
) {
  const selected = await read.get(`devices/${pathPart(target)}`, device);
  if (selected.id !== target) throw unreadable();
  return (
    isOwn({ ownAddresses }, selected.macAddress) ||
    isOwn({ ownAddresses }, selected.ipAddress) ||
    selected.ipAddress === consoleHost ||
    (await uplinkDevices(read, own, consoleHost)).some(
      ({ id }) => id === target,
    )
  );
}

async function policyTouchesHome(
  read: Reader,
  own: readonly Client[],
  policy: z.output<typeof policySchema>,
  becomes: "on" | "off",
) {
  const ips = localIps(own);
  const [zones, listed] = await Promise.all([
    read.list("firewall/zones", zone),
    read.list("networks", networks),
  ]);
  if (
    ![policy.source, policy.destination].every((side) =>
      zones.some(({ id }) => id === side.zoneId),
    )
  )
    throw unreadable();
  const subnets = await Promise.all(
    listed.map(async ({ id, name }) => {
      const found = await networkDetails(read, id);
      return ranges(found).map((subnet) => ({ id, name, subnet }));
    }),
  );
  const site: Site = { zones, networks: subnets.flat() };
  return own.some((client, index) => {
    const ip = ips[index] ?? "";
    const ids = new Set(
      site.networks
        .filter(({ subnet }) => isInSubnet(ip, subnet))
        .map(({ id }) => id),
    );
    if (ids.size !== 1) throw unreadable();
    return (
      touchesOwnTraffic(
        { ip, mac: "macAddress" in client ? client.macAddress : "" },
        policy,
        site,
        becomes,
      ) !== false
    );
  });
}

/** Checks the official service at the site named by the finished request. */
export async function cutsOffHome(
  request: Ask,
  saved: Record<string, string>,
  ownAddresses: readonly string[],
): Promise<boolean> {
  if (
    (request.method === "GET" || request.method === "HEAD") &&
    request.effect === "read"
  )
    return false;
  const [, version, sites, site, collection, target, item, detail] =
    decodeURIComponent(request.path).split("/");
  if (version !== "v1" || sites !== "sites" || !site) return true;
  if (collection === "networks" && request.method === "DELETE") {
    throw new ToolError(
      "not_allowed",
      "The official UniFi API cannot establish that this network is safe to delete.",
    );
  }
  if (
    collection === "hotspot" &&
    (target === "vouchers" ||
      (target === "guests" &&
        detail === "personal-wifi-password" &&
        request.method === "POST"))
  )
    return true;
  // A new broadcast can also reconfigure radios on existing access points.
  if (
    collection === "wifi" &&
    target === "broadcasts" &&
    (request.method === "POST" ||
      (request.method === "DELETE" && request.query !== ""))
  )
    return true;
  // Reordering changes which rule wins. Existing traffic lists and DNS may
  // be referenced by shared rules or used to reach the tunnel.
  if (
    collection === "dns" ||
    collection === "switching" ||
    (collection === "acl-rules" && target === "ordering") ||
    (collection === "firewall" && item === "ordering")
  )
    return true;
  if (collection === "traffic-matching-lists") {
    return request.method !== "POST" || target !== undefined;
  }
  // In 11.1.65 this PATCH changes only logging and reporting.
  if (
    collection === "firewall" &&
    target === "policies" &&
    item &&
    request.method === "PATCH"
  ) {
    return !patch.safeParse(json(request.body)).success;
  }

  const read = reader(saved, site);
  if (collection === "acl-rules") {
    if (target) {
      const current = await read.get(`acl-rules/${pathPart(target)}`, acl);
      if (current.id !== target || current.enabled) return true;
    }
    if (request.method === "DELETE") return !target;
    return checked(acl, json(request.body)).enabled;
  }
  if (collection === "firewall" && target === "zones") {
    // Creating an empty zone attaches no network. A change to an existing
    // zone can alter how any policy that references it routes traffic.
    return (
      request.method !== "POST" ||
      item !== undefined ||
      checked(zone.pick({ networkIds: true }), json(request.body)).networkIds
        .length !== 0
    );
  }
  const all = await read.list("clients", clients);
  const own = all.filter((client) => ownClient(ownAddresses, client));
  if (own.length === 0) throw unreadable();

  const consoleHost = URL.parse(saved.address ?? "")?.hostname;
  switch (collection) {
    case "clients":
      if (!target || !all.some(({ id }) => id === target)) throw unreadable();
      return own.some(({ id }) => id === target);
    case "devices":
      return !target || onUplink(read, own, target, ownAddresses, consoleHost);
    case "networks": {
      // The official ranges checked below are IPv4, so each management
      // address must be comparable to them.
      const consoleIp = checked(z.ipv4(), consoleHost);
      const uplinkIps = (await uplinkDevices(read, own, consoleIp)).map(
        ({ ipAddress }) => checked(z.ipv4(), ipAddress),
      );
      const ips = [
        consoleIp,
        ...uplinkIps,
        ...localIps(own),
        ...ownAddresses.filter((ip) => ipToNumber(ip) !== null),
      ];
      const configs = [];
      if (target) {
        configs.push(await networkDetails(read, target));
      }
      configs.push(checked(network, json(request.body)));
      if (
        configs.some(({ ipv6Configuration }) => ipv6Configuration != null) &&
        ownAddresses.some(
          (ip) => z.ipv6().safeParse(ip).success && !/^fe[89ab]/i.test(ip),
        )
      ) {
        throw unreadable();
      }
      return configs
        .flatMap(ranges)
        .some((range) => ips.some((ip) => isInSubnet(ip, range)));
    }
    case "wifi":
      // The official client records don't identify the Wi-Fi broadcast.
      return own.some(({ type }) => type !== "WIRED");
    case "firewall": {
      if (target !== "policies") return true;
      if (item) {
        const current = await read.get(
          `firewall/policies/${pathPart(item)}`,
          policySchema,
        );
        if (current.id !== item) throw unreadable();
        if (
          current.enabled &&
          (await policyTouchesHome(read, own, current, "off"))
        )
          return true;
      }
      if (request.method === "DELETE") return !item;
      const next = checked(policySchema, json(request.body));
      return next.enabled && policyTouchesHome(read, own, next, "on");
    }
    case "hotspot":
      return (
        target !== "guests" ||
        own.some(
          (client) => !("access" in client) || client.access.type === "GUEST",
        )
      );
    default:
      return true;
  }
}
