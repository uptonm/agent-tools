"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../auth/clerk";
import {
  findHomeBox,
  removeHomeBox,
  replaceAccessToken,
  replaceHomeBoxToken,
  saveHomeBox,
} from "../../db/home-box";
import { listMachines } from "../../db/machines";
import { awaitNewToken, checkTunnel, type Finding } from "../../home-box/check";
import { ask } from "../../home-box/send";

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
  redirect(`/home-box?problem=${finding}`);

export async function setUp(form: FormData) {
  const userId = await requireOwner();
  const { data: box } = boxSchema.safeParse(Object.fromEntries(form));
  if (!box) return report("input");
  const machines = await listMachines(userId);
  const machine = machines.find(({ id }) => id === box.machineId);
  if (!machine || machine.revokedAt) return report("input");

  const finding = await checkTunnel(box);
  if (finding) return report(finding);
  await saveHomeBox(userId, box);
  await greet(userId);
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
  revalidatePath("/home-box");
  redirect("/home-box");
}
