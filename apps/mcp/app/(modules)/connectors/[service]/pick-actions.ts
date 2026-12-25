"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { findConnector } from "../../../../calls/check-connector";
import { picksOf, turnOff, turnOn } from "../../../../connect/picks";
import { lookSoon } from "../../../../queue/look";
import { repoSwitched } from "../../../../repo-texts/specs";
import { attempt } from "../../../../server/attempt";
import { pathOf } from "../draft";

const pressed = z.tuple([z.string(), z.string().min(1).max(100), z.boolean()]);

/**
 * The owner switches one thing on or off, such as a repo, with their own
 * sign-in. This is the only way to change that list. Says what went wrong, and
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
  const { ok, ...rest } = await attempt(
    () => (isOn ? turnOn : turnOff)(userId, connector, id),
    "A switch on a connector's page",
  );
  if (!ok && "error" in rest) return { problem: rest.error.message };
  if (connector.service === "github") {
    await repoSwitched(userId, Number(id), isOn);
    // What waited for this repo goes on.
    if (isOn) lookSoon(userId);
  }
  revalidatePath(pathOf(connector.service));
  return {};
}
