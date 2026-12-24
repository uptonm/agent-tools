import type { Keys } from "@agent-tools/cloudflare/home-box";
import { type SavedSetup, saveBoxOf } from "../../db/home-box-setups";
import { checkTunnel, type Finding } from "../check";

/** A run that is done, while the home box isn't saved yet. */
export interface Waiting {
  readonly tag: string;
  readonly machineId: string;
  readonly hostname: string;
  readonly keys: Keys;
}

export function waitingIn(setup: SavedSetup | undefined): Waiting | undefined {
  if (!setup || setup.isBusy) return undefined;
  const { machineId, made, keys } = setup;
  // The record comes last.
  if (!machineId || !made?.ids.record || !keys) return undefined;
  const { tag, hostname } = made;
  return { tag, machineId, hostname, keys: keys as Keys };
}

/**
 * Saves the home box, once a request from outside was refused without the
 * service token and let through with it. Only then can the box get the token
 * that opens the tunnel. Until then nothing is behind the address.
 */
export async function saveOnceLocked(
  userId: string,
  waiting: Waiting,
): Promise<Finding | undefined> {
  const { hostname, keys } = waiting;
  const address = `https://${hostname}`;
  const finding = await checkTunnel({ address, ...keys });
  // As far as a request can get while the tunnel is closed.
  if (finding !== undefined && finding !== "tunnel") return finding;
  await saveBoxOf(userId, waiting);
  return undefined;
}
