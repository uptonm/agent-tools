import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { UnifiClient } from "../client";
import { firstText, textOf } from "../record";
import { getFromCollection } from "./collections/collection";
import { connectedClients, knownClients } from "./collections/devices";
import { findOfficialPath } from "./find-official";

async function findConnected(client: UnifiClient, ref: string) {
  const found = await getFromCollection(client, connectedClients, ref);
  return {
    mac: textOf(found, "mac"),
    name: firstText(found, "name", "hostname", "mac"),
  };
}

/** A blocked client isn't connected, so this also looks among all known ones. */
async function findKnown(client: UnifiClient, ref: string) {
  try {
    return await findConnected(client, ref);
  } catch (error) {
    if (!(error instanceof ToolError) || error.code !== "not_found") {
      throw error;
    }
  }
  const found = await getFromCollection(client, knownClients, ref);
  return {
    mac: textOf(found, "mac"),
    name: firstText(found, "name", "hostname", "mac"),
  };
}

export async function blockClient(client: UnifiClient, ref: string) {
  const { mac, name } = await findKnown(client, ref);
  await client.command("stamgr", { cmd: "block-sta", mac });
  return { client: name, mac, blocked: true };
}

export async function unblockClient(client: UnifiClient, ref: string) {
  const { mac, name } = await findKnown(client, ref);
  await client.command("stamgr", { cmd: "unblock-sta", mac });
  return { client: name, mac, blocked: false };
}

/** Kicks it off the network. Most devices come straight back. */
export async function reconnectClient(client: UnifiClient, ref: string) {
  const { mac, name } = await findConnected(client, ref);
  await client.command("stamgr", { cmd: "kick-sta", mac });
  return { client: name, mac, disconnected: true };
}

export async function authorizeGuest(
  client: UnifiClient,
  ref: string,
  minutes: number | undefined,
) {
  const { mac, name } = await findConnected(client, ref);
  const path = await findOfficialPath(client, "clients", mac);
  await client.official.post(
    `${path}/actions`,
    {
      action: "AUTHORIZE_GUEST_ACCESS",
      ...(minutes === undefined ? {} : { timeLimitMinutes: minutes }),
    },
    z.unknown(),
  );
  return { client: name, mac, authorized: true, minutes: minutes ?? null };
}
