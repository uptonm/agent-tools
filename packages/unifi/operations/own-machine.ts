import { refuse } from "@agent-tools/internal";
import type { UnifiContext } from "../context";
import { textOf, type UnifiRecord } from "../record";
import { connectedClients } from "./collections/devices";
import { isSameMac } from "./find-one";

/**
 * Keeps the machine at home connected. Agent Tools reaches everything there
 * through it, this controller too, so a tool that cut it off couldn't undo that.
 */

const CANT_TELL =
  "Agent Tools can't tell which of the clients is the machine at home. Make sure that this doesn't cut it off, because nothing at home can be reached without it.";

/** Whether an address is one of the machine's own. */
export const isOwn = (
  { ownAddresses }: Pick<UnifiContext, "ownAddresses">,
  address: string,
) => ownAddresses.some((own) => own === address || isSameMac(own, address));

/** How it's connected now: twice when it's on a cable and on Wi-Fi. Empty when nobody can tell. */
export const findOwnConnections = async (
  context: UnifiContext,
): Promise<UnifiRecord[]> =>
  (await context.client.list(connectedClients.path)).filter(
    (client) =>
      isOwn(context, textOf(client, "mac")) ||
      isOwn(context, textOf(client, "ip")),
  );

export const refuseOwn = (why: string) =>
  refuse(
    `${why}, which Agent Tools itself needs. If you mean to, do it in UniFi.`,
  );

/**
 * Refuses when `hits` is true for a way that the machine at home is connected.
 * It says undefined when it can't tell. Returns what to add to the preview.
 */
export async function guardOwnMachine(
  context: UnifiContext,
  why: string,
  hits: (connection: UnifiRecord) => boolean | undefined,
): Promise<string | undefined> {
  const answers = (await findOwnConnections(context)).map(hits);
  if (answers.includes(true)) throw refuseOwn(why);
  return answers.length === 0 || answers.includes(undefined)
    ? CANT_TELL
    : undefined;
}

/** The same for a client, which may be offline. */
export async function guardOwnClient(
  context: UnifiContext,
  { mac, name }: { mac: string; name: string },
): Promise<string | undefined> {
  const why = `${name} is the machine at home`;
  if (isOwn(context, mac)) throw refuseOwn(why);
  return guardOwnMachine(context, why, (own) =>
    isSameMac(textOf(own, "mac"), mac),
  );
}

/** The same for an address that something is about to use or lead to. */
export async function guardOwnAddress(
  context: UnifiContext,
  ip: string,
): Promise<string | undefined> {
  const why = `${ip} is the machine at home`;
  if (isOwn(context, ip)) throw refuseOwn(why);
  return guardOwnMachine(context, why, (own) => own.ip === ip);
}
