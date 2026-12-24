"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import {
  findHomeBox,
  removeHomeBox,
  replaceAccessToken,
  replaceHomeBoxToken,
  saveHomeBox,
} from "../../../db/home-box";
import { forgetSetup, noteSetup, readSetup } from "../../../db/home-box-setups";
import {
  awaitNewToken,
  checkTunnel,
  type Finding,
} from "../../../home-box/check";
import { ask } from "../../../home-box/send";
import { saveOnceLocked, waitingIn } from "../../../home-box/setup/lock";
import { findUsableMachine } from "../../../home-box/setup/plan";

const LOOPBACK = new Set(["localhost", "127.0.0.1"]);

const accessSchema = z.object({
  accessId: z.string().trim().min(1),
  accessSecret: z.string().trim().min(1),
  accessExpiresOn: z.iso
    .date()
    .or(z.literal(""))
    .default("")
    .transform((date) => date || null),
});

const boxSchema = accessSchema.extend({
  machineId: z.uuid(),
  address: z
    .url()
    .transform((address) => new URL(address))
    // The service token is in the headers, so it only travels encrypted.
    .refine((url) => url.protocol === "https:" || LOOPBACK.has(url.hostname))
    .transform((url) => url.origin),
});

/** Back to the page, which shows the finding. Nothing was saved. */
const report = (finding: Finding | "input"): never =>
  redirect(`/home-connection?problem=${finding}`);

export async function setUp(form: FormData) {
  const userId = await requireOwner();
  const { data: box } = boxSchema.safeParse(Object.fromEntries(form));
  if (!box) return report("input");
  if (!(await findUsableMachine(userId, box.machineId))) return report("input");

  const finding = await checkTunnel(box);
  if (finding) return report(finding);
  // An unfinished setup with Cloudflare can't take over any more.
  await noteSetup(userId, { keys: null });
  await saveHomeBox(userId, box);
  await greet(userId);
}

/** After the setup with Cloudflare: saves the home box once the lock was seen to work. */
export async function checkLock() {
  const userId = await requireOwner();
  const waiting = waitingIn(await readSetup(userId));
  const finding = waiting && (await saveOnceLocked(userId, waiting));
  if (finding) redirect(`/home-connection?waiting=${finding}`);
  back();
}

/** Leaves what a setup made on Cloudflare to the owner. */
export async function forget() {
  await forgetSetup(await requireOwner());
  back();
}

/** Looks for a new machine. Stays on the page, which remembers those that it knew. */
export async function look() {
  await requireOwner();
  revalidatePath("/home-connection");
}

/** Looks again. The page itself asks the box. */
export async function checkBox() {
  await requireOwner();
  back();
}

export async function replaceAccess(form: FormData) {
  const userId = await requireOwner();
  const { data: access } = accessSchema.safeParse(Object.fromEntries(form));
  const box = await findHomeBox(userId);
  if (!access || !box) return report("input");

  // The old one stays until the new one works.
  const sent = await ask({ ...box, ...access }, { kind: "hello" });
  if ("problem" in sent) return report(sent.problem);
  await replaceAccessToken(userId, access);
  back();
}

export async function replaceToken() {
  const userId = await requireOwner();
  await replaceHomeBoxToken(userId);
  await greet(userId);
}

export async function remove() {
  await removeHomeBox(await requireOwner());
  back();
}

/** Has the box fetch its new token now, so the old one stops working now. */
async function greet(userId: string) {
  const box = await findHomeBox(userId);
  if (box) await awaitNewToken(box);
  back();
}

function back(): never {
  revalidatePath("/home-connection");
  redirect("/home-connection");
}
