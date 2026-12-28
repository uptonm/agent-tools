"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { digestOf } from "../../../../db/sealed-values";
import { LONGEST_SENTENCE } from "../../../../decisions/kind";
import { askerOf, listWaiting } from "../../../../decisions/look";
import { withdrawPlansAsOwner } from "../../../../decisions/withdraw";
import type { PlanToStart } from "../../../../queue/kinds";

const batch = z.object({
  reason: z.string().trim().min(1).max(LONGEST_SENTENCE),
  items: z
    .array(
      z.object({
        id: z.uuid(),
        seen: z.string().min(1),
        plan: z.string(),
        requester: z.string(),
        address: z.string().optional(),
      }),
    )
    .min(1)
    .max(25),
});

type BatchState = {
  error?: string;
  preview?: z.infer<typeof batch>;
  proof?: string;
  results?: { id: string; plan: string; status: string }[];
};

export async function bulkWithdraw(
  _previous: BatchState,
  form: FormData,
): Promise<BatchState> {
  const userId = await requireOwner();
  const payload = form.get("preview");
  if (typeof payload === "string") {
    if (digestOf("bulk-plan-withdraw", userId, payload) !== form.get("proof"))
      return { error: "Open a new preview before withdrawing." };
    const { items, reason } = batch.parse(JSON.parse(payload));
    const results = await withdrawPlansAsOwner(userId, items, reason);
    revalidatePath("/", "layout");
    const retry = items.filter(({ id }) =>
      results.some(
        (result) => result.id === id && result.status === "Try again",
      ),
    );
    if (retry.length > 0) {
      const preview = { reason, items: retry };
      return {
        results,
        preview,
        proof: digestOf("bulk-plan-withdraw", userId, JSON.stringify(preview)),
      };
    }
    return { results };
  }

  const reason = batch.shape.reason.safeParse(form.get("reason"));
  if (!reason.success)
    return { error: "Enter a reason for withdrawing these requests." };
  if (form.get("kind") !== "start-plan")
    return { error: "Choose the Start plan request kind." };
  const planFilter = String(form.get("plan") ?? "").trim();
  const requesterFilter = String(form.get("requester") ?? "").trim();
  const items: z.infer<typeof batch>["items"] = [];
  for (const row of await listWaiting(userId, {
    kind: "start-plan",
    onlyLooks: true,
  })) {
    if (
      row.isUnreadable ||
      row.status !== "waiting" ||
      !row.seen ||
      !row.shown?.details
    )
      continue;
    const { plan, repo } = row.shown.details as PlanToStart;
    const [planId] = row.about.split(" ", 1);
    if (planFilter && plan !== planFilter && planId !== planFilter) continue;
    const requester = await askerOf(row);
    if (requesterFilter && requester?.returnsTo !== requesterFilter) continue;
    items.push({
      id: row.id,
      seen: row.seen,
      plan: repo ? `${plan} (${repo})` : plan,
      requester: requester?.name ?? "Owner or unknown requester",
      ...(requester?.returnsTo && { address: requester.returnsTo }),
    });
    if (items.length > 25)
      return {
        error:
          "More than 25 requests match. Narrow the plan or requester filter.",
      };
  }
  if (!items.length) return { error: "No waiting plan requests match." };
  const preview = { reason: reason.data, items };
  return {
    preview,
    proof: digestOf("bulk-plan-withdraw", userId, JSON.stringify(preview)),
  };
}
