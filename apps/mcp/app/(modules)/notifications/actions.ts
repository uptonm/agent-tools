"use server";

import { setTimeout as sleep } from "node:timers/promises";
import { waitUntil } from "@vercel/functions";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import {
  findUnseen,
  forgetDevice,
  setDeviceSound,
  switchDevice,
} from "../../../db/devices";
import { setNotificationSound } from "../../../db/notification-sounds";
import { pushKeys } from "../../../notify/keys";
import { reasonOptions } from "../../../notify/log-entries";
import { sendTest } from "../../../notify/notify";
import { turnOn } from "../../../notify/turn-on";
import type { Subscribed } from "./this-browser";

const deviceIdSchema = z.string().regex(/^[0-9a-f]{64}$/);

/** Approvals has a word about a device that gets none. */
const showChange = () => revalidatePath("/", "layout");

/** The page isn't there either when this site sends none. */
function requireKeys(): void {
  if (!pushKeys()) throw new Error("This site sends no notifications.");
}

/** False when this browser's push service is one that we don't send to. */
export async function turnOnHere(subscribed: Subscribed): Promise<boolean> {
  const userId = await requireOwner();
  requireKeys();
  const isSaved = await turnOn(userId, subscribed);
  showChange();
  return isSaved;
}

/** One that was turned on in its own browser before. */
export async function switchTo(id: string, isOn: boolean): Promise<void> {
  const userId = await requireOwner();
  requireKeys();
  await switchDevice(userId, deviceIdSchema.parse(id), z.boolean().parse(isOn));
  showChange();
}

export async function forget(id: string): Promise<boolean> {
  const userId = await requireOwner();
  const removed = await forgetDevice(userId, deviceIdSchema.parse(id));
  showChange();
  return removed;
}

/** Let the owner close the app. Look up the subscription only when sending. */
export async function testAfterClosing(id: string): Promise<void> {
  const userId = await requireOwner();
  requireKeys();
  const device = deviceIdSchema.parse(id);
  waitUntil(
    sleep(10_000)
      .then(() => sendTest(userId, device))
      .catch(() =>
        console.error("Could not send the delayed test notification."),
      ),
  );
}

export async function muteDevice(id: string, muted: boolean): Promise<void> {
  const userId = await requireOwner();
  requireKeys();
  await setDeviceSound(
    userId,
    deviceIdSchema.parse(id),
    z.boolean().parse(muted),
  );
  showChange();
}

export async function muteReason(
  reason: string,
  muted: boolean,
): Promise<void> {
  const userId = await requireOwner();
  requireKeys();
  await setNotificationSound(
    userId,
    z.enum(reasonOptions).parse(reason),
    z.boolean().parse(muted),
  );
  showChange();
}

/** What became of the owner's test, in words. */
export async function test() {
  const userId = await requireOwner();
  requireKeys();
  const { sent, failed, deliveries } = await sendTest(userId);
  showChange();
  const many = (count: number) =>
    `${count} ${count === 1 ? "device" : "devices"}`;
  const summary =
    failed === 0
      ? sent
        ? `Sent to ${many(sent)}.`
        : "No devices were enabled."
      : sent === 0
        ? `It didn't get to ${many(failed)}. Turn notifications off and on again there.`
        : `Sent to ${many(sent)}. It didn't get to ${many(failed)}.`;
  return { summary, deliveries };
}

/**
 * The page for what came while this device was away: the request, if it's only
 * one. Undefined when the owner has seen it, or nothing came.
 */
export async function findNews(
  id: string,
  secondsAway: number,
): Promise<string | undefined> {
  const userId = await requireOwner();
  const news = await findUnseen(
    userId,
    deviceIdSchema.parse(id),
    z.number().min(0).max(1e9).parse(secondsAway),
  );
  return news && (news.count === 1 ? news.lastPath : "/approvals");
}
