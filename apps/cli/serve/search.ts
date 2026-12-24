import {
  type DeviceSearch,
  type Found,
  hasTrustedCertificate,
  MAX_FOUND,
  ToolError,
} from "@agent-tools/internal";
import { ownNeighbours } from "./own-network";

/**
 * Looks for one service on the box's own network. Only runs when the user
 * presses a button on the Connectors page. It asks each address for a page
 * that anyone may see, and sends no key, password or cookie.
 */

const LIMITS = {
  /** How many addresses it asks at the same time. */
  atOnce: 64,
  /** For one address. */
  addressMs: 1_000,
  /** For everything together. The hosted app waits a little longer. */
  searchMs: 10_000,
};

export type Search = (find: DeviceSearch) => Promise<Found>;

/** What answers at one address, or undefined when it isn't the service. */
async function look(
  address: string,
  { isAt }: DeviceSearch,
  signal: AbortSignal,
): Promise<Found[number] | undefined> {
  // Any certificate will do here, because nothing secret is sent.
  const device = { label: "device", address, acceptSelfSigned: "yes" };
  const isIt = await isAt(device, signal).catch(() => false);
  if (!isIt) return undefined;
  const isTrusted =
    address.startsWith("http:") ||
    (await hasTrustedCertificate(address, signal));
  return { address, isTrusted };
}

/** `getHosts` says where to look. One search at a time. */
export function createSearch(
  getHosts: () => Promise<string[]>,
  { atOnce, addressMs, searchMs } = LIMITS,
): Search {
  let isBusy = false;

  async function search(find: DeviceSearch): Promise<Found> {
    const hosts = (await getHosts()).values();
    const enough = new AbortController();
    const end = AbortSignal.any([enough.signal, AbortSignal.timeout(searchMs)]);
    const found: Found = [];
    const lookOn = async () => {
      for (const host of hosts) {
        if (end.aborted) return;
        const signal = AbortSignal.any([end, AbortSignal.timeout(addressMs)]);
        const one = await look(find.addressOn(host), find, signal);
        if (one && found.length < MAX_FOUND) found.push(one);
        if (found.length === MAX_FOUND) enough.abort();
      }
    };
    await Promise.all(Array.from({ length: atOnce }, lookOn));
    return found;
  }

  return async (find) => {
    if (isBusy) {
      throw new ToolError(
        "rate_limited",
        "The machine at home is still searching. Try again in a few seconds.",
      );
    }
    isBusy = true;
    try {
      return await search(find);
    } finally {
      isBusy = false;
    }
  };
}

export const searchOwnNetwork = createSearch(ownNeighbours);
