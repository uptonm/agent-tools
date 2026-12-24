"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { approve, deny } from "../../../approvals/decide";
import { attempt } from "../../../attempt";
import { requireOwner } from "../../../auth/clerk";

const idIn = (form: FormData) => z.uuid().parse(form.get("id"));

/** Back to the page, which looks up what became of the request. */
function show(id: string, isChanged = false): never {
  // The frame counts what waits, and otherwise stays as it is.
  revalidatePath("/", "layout");
  redirect(`/approvals?last=${id}${isChanged ? "&changed=1" : ""}`);
}

export async function approveRequest(form: FormData) {
  const userId = await requireOwner();
  const id = idIn(form);
  let isChanged = false;
  // When it can't be described any more, the page shows why.
  await attempt(async () => {
    const { status } = await approve(userId, id, String(form.get("seen")));
    isChanged = status === "changed";
  });
  show(id, isChanged);
}

export async function denyRequest(form: FormData) {
  const userId = await requireOwner();
  const id = idIn(form);
  await deny(userId, id);
  show(id);
}
