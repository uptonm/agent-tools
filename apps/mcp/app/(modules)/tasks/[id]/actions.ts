"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { startNow } from "../../../../queue/task-detail";
import { attempt } from "../../../../server/attempt";
import { listAddress } from "../task-address";

const input = z.object({
  id: z.string().min(1).max(200),
  snapshot: z.base64url().length(43),
  list: z.string().max(7000),
});

export async function pressNow(form: FormData) {
  const userId = await requireOwner();
  const parsed = input.safeParse(Object.fromEntries(form));
  if (!parsed.success) notFound();
  const { id, snapshot, list } = parsed.data;
  const result = await attempt(
    () => startNow(userId, id, snapshot),
    "Starting a task from its page",
  );
  if (result.ok) revalidatePath("/tasks");
  const query = new URLSearchParams({ list: listAddress(list) });
  if (!result.ok) query.set("notSaved", "1");
  redirect(`/tasks/${encodeURIComponent(id)}?${query}`);
}
