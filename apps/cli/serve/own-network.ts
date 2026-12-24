import { createSocket } from "node:dgram";
import { existsSync } from "node:fs";
import { type NetworkInterfaceInfo, networkInterfaces } from "node:os";
import { ToolError } from "@agent-tools/internal";
import { z } from "zod";

/** Which addresses a search may try: the ones next to the box, on its home network. */

/** The most neighbours that a search tries. A larger network is searched around the box only. */
const WIDEST_PREFIX = 24;
/** Between two machines, and so not a network to search. */
const NARROWEST_PREFIX = 30;
/** Networks of VPNs, containers and virtual machines. */
const NOT_HOME =
  /^(tun|tap|wg|utun|tailscale|ts|zt|ppp|ipsec|nordlynx|docker|br-|veth|virbr|vmnet|vboxnet|cni|flannel|podman|lxc|lxd|incus)/;

const toNumber = (address: string) =>
  address.split(".").reduce((total, part) => total * 256 + Number(part), 0);

const toAddress = (number: number) =>
  [24, 16, 8, 0].map((shift) => (number >>> shift) & 255).join(".");

const isIn = (address: string, network: string, prefix: number) => {
  const size = 2 ** (32 - prefix);
  const blockOf = (each: string) => Math.floor(toNumber(each) / size);
  return blockOf(address) === blockOf(network);
};

/** The ranges that routers at home hand out, and no others. */
const isPrivate = (address: string) =>
  isIn(address, "10.0.0.0", 8) ||
  isIn(address, "172.16.0.0", 12) ||
  isIn(address, "192.168.0.0", 16);

type Networks = Readonly<Record<string, NetworkInterfaceInfo[] | undefined>>;

/** What a network without a MAC address of its own says it has. */
const NO_MAC = "00:00:00:00:00:00";

/**
 * The MAC and IP addresses that others at home know this machine by.
 * `networks` is what `networkInterfaces` gives.
 */
export function addressesIn(networks: Networks): string[] {
  const all = Object.entries(networks)
    .filter(([name]) => !NOT_HOME.test(name))
    .flatMap(([, addresses = []]) => addresses)
    .filter(({ internal }) => !internal)
    .flatMap(({ mac, address }) => [mac, address]);
  return [...new Set(all)].filter((each) => each !== NO_MAC);
}

/**
 * Every address next to `own`, and its own. Undefined when it isn't on a
 * network at home. `networks` is what `networkInterfaces` gives.
 */
export function neighboursOf(
  own: string,
  networks: Networks,
): string[] | undefined {
  if (!z.ipv4().safeParse(own).success || !isPrivate(own)) return undefined;
  for (const [name, addresses = []] of Object.entries(networks)) {
    const cidr = addresses.find(({ address }) => address === own)?.cidr;
    if (!cidr) continue;
    const narrowest = Number(cidr.split("/")[1]);
    if (NOT_HOME.test(name) || !(narrowest <= NARROWEST_PREFIX)) {
      return undefined;
    }
    const size = 2 ** (32 - Math.max(narrowest, WIDEST_PREFIX));
    const first = Math.floor(toNumber(own) / size) * size;
    // Without the first and last address, which belong to no one device.
    return Array.from({ length: size - 2 }, (_, index) =>
      toAddress(first + index + 1),
    );
  }
  return undefined;
}

/**
 * The address that this machine uses to go out. Only asks the system which way
 * it would send: a UDP socket that connects sends nothing. The address it asks
 * about is set aside for examples, so it's nobody's.
 */
function outgoingAddress(): Promise<string | undefined> {
  return new Promise((resolve) => {
    const socket = createSocket("udp4");
    const finish = (address?: string) => {
      socket.close();
      resolve(address);
    };
    socket.once("error", () => finish());
    socket.connect(9, "192.0.2.1", () => finish(socket.address().address));
  });
}

/** Docker and Podman leave one of these in every container. */
const isContainer = () =>
  existsSync("/.dockerenv") || existsSync("/run/.containerenv");

/** The addresses to try. Throws when the box isn't on a network at home, as far as it can tell. */
export async function ownNeighbours(): Promise<string[]> {
  const own = isContainer() ? undefined : await outgoingAddress();
  const neighbours = own && neighboursOf(own, networkInterfaces());
  if (neighbours) return neighbours;
  throw new ToolError(
    "not_found",
    "The machine at home can't tell which network is your home network, because it's in a container or its traffic goes through a VPN. Type the address in instead.",
  );
}
