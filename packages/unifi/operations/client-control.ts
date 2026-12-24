import { lines, type Plan } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiClient } from "../client";
import type { UnifiContext } from "../context";
import {
  describeClient,
  type FoundClient,
  findConnected,
  findKnown,
} from "./find-client";
import { findOfficialPath } from "./find-official";
import { guardOwnClient } from "./own-machine";

export async function planBlock(
  context: UnifiContext,
  ref: string,
): Promise<Plan> {
  const { client } = context;
  const found = await findKnown(client, ref);
  const { mac, name } = found;
  return {
    description: lines(
      `Now: ${describeClient(found)}`,
      "Would change: blocked, so it can't get on the network until it's unblocked",
      await guardOwnClient(context, found),
    ),
    async apply() {
      await client.command("stamgr", { cmd: "block-sta", mac });
      return { client: name, mac, blocked: true };
    },
  };
}

export async function planUnblock(
  { client }: UnifiContext,
  ref: string,
): Promise<Plan> {
  const found = await findKnown(client, ref);
  const { mac, name } = found;
  return {
    description: lines(
      `Now: ${describeClient(found)}`,
      "Would change: no longer blocked, so it can get on the network again",
    ),
    async apply() {
      await client.command("stamgr", { cmd: "unblock-sta", mac });
      return { client: name, mac, blocked: false };
    },
  };
}

/** Kicks it off the network. Most devices come straight back. */
export async function planReconnect(
  context: UnifiContext,
  ref: string,
): Promise<Plan> {
  const { client } = context;
  const found = await findConnected(client, ref);
  const { mac, name } = found;
  return {
    description: lines(
      `Now: ${describeClient(found)}`,
      "Would change: taken off the network. Most devices come straight back",
      await guardOwnClient(context, found),
    ),
    async apply() {
      await client.command("stamgr", { cmd: "kick-sta", mac });
      return { client: name, mac, disconnected: true };
    },
  };
}

async function setGuestAccess(
  client: UnifiClient,
  { mac }: FoundClient,
  input: { action: string; timeLimitMinutes?: number },
) {
  const path = await findOfficialPath(client, "clients", mac);
  await client.official.post(`${path}/actions`, input, z.unknown());
}

export async function planGuestAccess(
  { client }: UnifiContext,
  ref: string,
  minutes: number | undefined,
): Promise<Plan> {
  const found = await findConnected(client, ref);
  const { mac, name } = found;
  return {
    description: lines(
      `Now: ${describeClient(found)}`,
      `Would change: on the guest network without a voucher or password, ${minutes === undefined ? "for as long as the site allows" : `for ${minutes} minutes`}`,
    ),
    async apply() {
      await setGuestAccess(client, found, {
        action: "AUTHORIZE_GUEST_ACCESS",
        ...(minutes !== undefined && { timeLimitMinutes: minutes }),
      });
      return { client: name, mac, authorized: true, minutes: minutes ?? null };
    },
  };
}

export async function planGuestEnd(
  context: UnifiContext,
  ref: string,
): Promise<Plan> {
  const { client } = context;
  const found = await findConnected(client, ref);
  const { mac, name } = found;
  return {
    description: lines(
      `Now: ${describeClient(found)}`,
      "Would change: off the guest network, until somebody lets it in again or it uses a voucher",
      await guardOwnClient(context, found),
    ),
    async apply() {
      await setGuestAccess(client, found, {
        action: "UNAUTHORIZE_GUEST_ACCESS",
      });
      return { client: name, mac, authorized: false };
    },
  };
}
