"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { approve, deny } from "../../../approvals/decide";
import { attempt } from "../../../attempt";
import { requireOwner } from "../../../auth/clerk";
import type { NotRun } from "./outcome";

const idIn = (form: FormData) => z.uuid().parse(form.get("id"));

/** To the request's own page, which looks up what became of it. */
function show(id: string, notRun?: NotRun): never {
  // The frame counts what waits, and otherwise stays as it is.
  revalidatePath("/", "layout");
  redirect(`/approvals/${id}${notRun ? `?notRun=${notRun}` : ""}`);
}

export async function approveRequest(form: FormData) {
  const userId = await requireOwner();
  const id = idIn(form);
  let notRun: NotRun | undefined = "refused";
  // When it can't be described any more, the page shows why.
  await attempt(async () => {
    const { status } = await approve(userId, id, String(form.get("seen")));
    notRun = status === "changed" || status === "paused" ? status : undefined;
  });
  show(id, notRun);
}

export async function denyRequest(form: FormData) {
  const userId = await requireOwner();
  const id = idIn(form);
  await deny(userId, id);
  show(id);
}
