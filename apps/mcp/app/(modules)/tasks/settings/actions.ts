"use server";

import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { set } from "../../../../queue/overview";
import { POOL_NAMES } from "../../../../queue/pools";
import { attempt } from "../../../../server/attempt";

async function save(change: () => Promise<void>): Promise<string | null> {
  const result = await attempt(change, "A change to Queue settings");
  if (!result.ok) {
    return result.error.code === "invalid_input"
      ? result.error.message
      : "That change couldn't be saved. Try again.";
  }
  revalidatePath("/tasks");
  revalidatePath("/tasks/settings");
  return null;
}

export async function setWorkers(value: unknown) {
  const userId = await requireOwner();
  const workers = z.number().int().min(1).max(8).safeParse(value);
  if (!workers.success) notFound();
  return save(() => set.workers(userId, workers.data));
}

export async function activatePools() {
  const userId = await requireOwner();
  return save(() => set.activatePools(userId));
}

const model = z.string().min(1).max(200);
const effort = z.string().max(50);
const poolChange = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("add"), model, effort }),
  z.object({ kind: z.literal("effort"), model, effort }),
  z.object({ kind: z.literal("replace"), model, withModel: model, effort }),
  z.object({ kind: z.literal("move"), model, to: z.enum(["up", "down"]) }),
  z.object({
    kind: z.literal("reorder"),
    model,
    beside: model,
    side: z.enum(["before", "after"]),
  }),
  z.object({ kind: z.literal("remove"), model }),
  z.object({ kind: z.literal("reset") }),
]);

export async function editPool(pool: unknown, change: unknown) {
  const userId = await requireOwner();
  const name = z.enum(POOL_NAMES).safeParse(pool);
  const edit = poolChange.safeParse(change);
  if (!name.success || !edit.success) notFound();
  return save(() => set.pool(userId, name.data, edit.data));
}
