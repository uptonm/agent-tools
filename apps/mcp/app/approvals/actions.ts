"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { approve, deny } from "../../approvals/decide";
import { attempt } from "../../attempt";
import { requireOwner } from "../../auth/clerk";

const idIn = (form: FormData) => z.uuid().parse(form.get("id"));

/** Back to the page, which looks up what became of the request. */
const show = (id: string, isChanged = false): never =>
  redirect(`/approvals?last=${id}${isChanged ? "&changed=1" : ""}`);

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
