import { pathPart } from "@agent-tools/internal";
import type { UnifiContext } from "../context";
import { firstText, textOf, type UnifiRecord } from "../record";
import { devices } from "./collections/devices";
import { ipToNumber, isInSubnet } from "./collections/ip";
import { networks } from "./collections/network";
import { isReservation, reservations } from "./collections/reservation";
import { describeClient, type FoundClient, findKnown } from "./find-client";
import { isSameMac } from "./find-one";
import { guardOwnAddress, guardOwnClient } from "./own-machine";
import { ALREADY, lines, type Plan, refuse } from "./plan";

/** What the controller remembers about a client: its name and its fixed address. */

const pathOf = (id: string) => `${reservations.path}/${pathPart(id)}`;

const nameOf = (record: UnifiRecord) =>
  firstText(record, "name", "hostname", "mac");

async function findSettings(
  { client }: UnifiContext,
  { mac, name }: FoundClient,
): Promise<{ id: string; all: UnifiRecord[]; settings: UnifiRecord }> {
  const all = await client.list(reservations.path);
  const settings = all.find((user) => isSameMac(textOf(user, "mac"), mac));
  const id = settings && textOf(settings, "_id");
  if (id) return { id, all, settings };
  throw refuse(
    `UniFi keeps no settings for ${name} yet. Give it a name in UniFi first.`,
  );
}

const fixedIpOf = (settings: UnifiRecord) =>
  isReservation(settings) ? textOf(settings, "fixed_ip") : "";

/** The first and last address of a network belong to no one device, and the gateway has its own. */
function guardUnusable(ip: string, network: UnifiRecord): void {
  const [gateway = "", length = ""] = textOf(network, "ip_subnet").split("/");
  const size = 2 ** (32 - Number(length));
  const place = (ipToNumber(ip) ?? 0) % size;
  if (ip === gateway) throw refuse(`${ip} is the gateway's own address.`);
  if (place === 0 || place === size - 1) {
    throw refuse(`${ip} isn't an address that a device can have.`);
  }
}

async function findNetwork({ client }: UnifiContext, ip: string) {
  const all = (await client.list(networks.path)).filter(({ ip_subnet }) =>
    Boolean(ip_subnet),
  );
  const network = all.find((each) => isInSubnet(ip, textOf(each, "ip_subnet")));
  if (network) return network;
  const known = all.map(
    (each) => `${textOf(each, "name")} ${textOf(each, "ip_subnet")}`,
  );
  throw refuse(
    `${ip} isn't in one of the networks: ${known.join(", ") || "none"}.`,
  );
}

/** Refuses an address that something else has, or is meant to get. */
async function guardTaken(
  { client }: UnifiContext,
  ip: string,
  mac: string,
  settings: readonly UnifiRecord[],
): Promise<void> {
  const [connected, equipment] = await Promise.all([
    client.list("stat/sta"),
    client.list(devices.path),
  ]);
  const isOther = (record: UnifiRecord) =>
    !isSameMac(textOf(record, "mac"), mac);
  const user =
    settings.find((each) => isOther(each) && fixedIpOf(each) === ip) ??
    [...connected, ...equipment].find(
      (each) => isOther(each) && each.ip === ip,
    );
  if (user) throw refuse(`${ip} already belongs to ${nameOf(user)}.`);
}

export async function planFixedIp(
  context: UnifiContext,
  ref: string,
  ip: string,
): Promise<Plan> {
  const { client } = context;
  const found = await findKnown(client, ref);
  const unsure = await guardOwnClient(context, found);
  await guardOwnAddress(context, ip);
  const { id, all, settings } = await findSettings(context, found);
  const before = fixedIpOf(settings);
  if (before === ip) throw refuse(ALREADY);
  const network = await findNetwork(context, ip);
  guardUnusable(ip, network);
  await guardTaken(context, ip, found.mac, all);

  const { mac, name, record } = found;
  const into = textOf(network, "name");
  const from = textOf(record, "network");
  return {
    description: lines(
      `Now: ${describeClient(found)}, ${before ? `always gets ${before}` : "no fixed address"}`,
      `Would change: always gets ${ip}, on the network ${into}, from the next time it connects`,
      from && from !== into
        ? `It's on the network ${from} now, and this address only works on ${into}.`
        : undefined,
      unsure,
    ),
    async apply() {
      await client.change("PUT", pathOf(id), {
        use_fixedip: true,
        fixed_ip: ip,
        network_id: textOf(network, "_id"),
      });
      return { client: name, mac, fixedIp: ip, network: into };
    },
  };
}

export async function planFixedIpRemoval(
  context: UnifiContext,
  ref: string,
): Promise<Plan> {
  const { client } = context;
  const found = await findKnown(client, ref);
  const unsure = await guardOwnClient(context, found);
  const { id, settings } = await findSettings(context, found);
  const before = fixedIpOf(settings);
  if (!before) throw refuse(`${found.name} has no fixed address.`);
  return {
    description: lines(
      `Now: ${describeClient(found)}, always gets ${before}`,
      "Would change: gets any free address of its network",
      unsure,
    ),
    async apply() {
      await client.change("PUT", pathOf(id), {
        use_fixedip: false,
      });
      return { client: found.name, mac: found.mac, fixedIp: null, before };
    },
  };
}

/** Only what UniFi calls it. Nothing changes for the client. */
export async function planClientName(
  context: UnifiContext,
  ref: string,
  name: string,
): Promise<Plan> {
  const { client } = context;
  const found = await findKnown(client, ref);
  const { id } = await findSettings(context, found);
  if (found.name === name) throw refuse(ALREADY);
  return {
    description: lines(
      `Now: ${describeClient(found)}`,
      `Would change: called ${name} in UniFi`,
    ),
    async apply() {
      await client.change("PUT", pathOf(id), { name });
      return { client: name, mac: found.mac, before: found.name };
    },
  };
}
