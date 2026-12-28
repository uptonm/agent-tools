"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { findConnector } from "../../../../calls/check-connector";
import { picksOf, turnOff, turnOn } from "../../../../connect/picks";
import { afterRepoSwitch } from "../../../../connectors/switched";
import { listReposOn } from "../../../../db/repos-on";
import { attempt } from "../../../../server/attempt";
import { pathOf } from "../draft";

const pressed = z.tuple([z.string(), z.string().min(1).max(100), z.boolean()]);

/**
 * The owner switches one thing on or off, such as a repo, with their own
 * sign-in. Says what went wrong, and
 * then nothing has changed.
 */
export async function flipPick(
  service: string,
  id: string,
  isOn: boolean,
): Promise<{ problem?: string }> {
  const userId = await requireOwner();
  const { success } = pressed.safeParse([service, id, isOn]);
  const connector = findConnector(service);
  if (!success || !connector || !picksOf(connector)) notFound();
  const isRepo = connector.service === "github";
  // By its name, which nobody knows here any more once it's off.
  const repo = isRepo
    ? (await listReposOn(userId))?.find((one) => String(one.id) === id)
    : undefined;
  const { ok, ...rest } = await attempt(
    () => (isOn ? turnOn : turnOff)(userId, connector, id),
    "A switch on a connector's page",
  );
  if (!ok && "error" in rest) return { problem: rest.error.message };
  if (isRepo) await afterRepoSwitch(userId, Number(id), isOn, repo?.name);
  revalidatePath(pathOf(connector.service));
  return {};
}
