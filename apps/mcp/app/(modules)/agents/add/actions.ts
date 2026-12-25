"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { change, NOTHING } from "../../../../access/permissions";
import { requireOwner } from "../../../../auth/clerk";
import {
  allowAgentRequest,
  denyAgentRequest,
} from "../../../../db/machine-requests";
import { afterDisconnect } from "../disconnect";
import { readChanges } from "../permissions";

const idIn = (form: FormData) => z.uuid().parse(form.get("request"));

/** Back to the same page, which then shows what became of it. */
const pageOf = (id: string, problem?: "changed") =>
  `/agents/add/${id}${problem ? `?problem=${problem}` : ""}`;

/**
 * The owner's Allow for an agent that asked from a machine. Gives what the form
 * shows, as it is there, as for any agent. Nothing is saved about the agent
 * before this. Where the page showed one with this name there already, the form
 * says which, and nothing happens when that's another one by now.
 */
export async function allowRequest(form: FormData) {
  const userId = await requireOwner();
  const id = idIn(form);
  const changes = readChanges(form);
  if (changes.length === 0) throw new Error("The form has no settings.");
  // The agent that the page showed under this name on this machine, if it showed one.
  const replaces = z
    .uuid()
    .nullable()
    .parse(form.get("replaces") || null);
  const allowed = await allowAgentRequest(
    userId,
    id,
    replaces,
    change(NOTHING, ...changes),
  );
  if (allowed === "changed") redirect(pageOf(id, "changed"));
  if (allowed !== "gone") {
    // The agent that this one replaced was disconnected in the same step.
    await afterDisconnect(allowed.emptied);
  }
  revalidatePath("/", "layout");
  redirect(pageOf(id));
}

export async function denyRequest(form: FormData) {
  await requireOwner();
  const id = idIn(form);
  await denyAgentRequest(id);
  redirect(pageOf(id));
}
