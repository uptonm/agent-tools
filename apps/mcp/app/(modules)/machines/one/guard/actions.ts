"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { change, NOTHING } from "../../../../../access/permissions";
import { requireOwner } from "../../../../../auth/clerk";
import { countAsUnnamed } from "../../../../../db/agents";
import { readChanges } from "../../../agents/permissions";
import { guardPageOf, LONGEST_NAME, pageOf } from "../../on-machines";

/**
 * The owner's word that their sign-ins on a machine no longer count as them,
 * but as its "Unnamed". Only the sign-ins that the page listed, by their IDs,
 * and only if all of them are still theirs there. Where the page showed an
 * Unnamed on that machine already, they join it, and what it may do stays.
 * Otherwise Unnamed starts with what the form shows.
 *
 * Nothing takes this back. To count as themselves there again, they sign in
 * anew, which makes a new sign-in.
 */
export async function guard(form: FormData) {
  const userId = await requireOwner();
  // All of it before anything changes, so a refused form changes nothing.
  const name = z.string().min(1).max(LONGEST_NAME).parse(form.get("name"));
  const machines = z
    .array(z.uuid())
    .min(1)
    .max(500)
    .parse(form.getAll("machine"));
  const joins = z
    .uuid()
    .nullable()
    .parse(form.get("joins") || null);
  const changes = joins ? [] : readChanges(form);
  if (!joins && changes.length === 0) {
    throw new Error("The form has no settings.");
  }
  const counted = await countAsUnnamed(
    userId,
    name,
    machines,
    joins,
    change(NOTHING, ...changes),
  );
  if (counted === "changed")
    redirect(guardPageOf(name, { problem: "changed" }));
  revalidatePath("/", "layout");
  redirect(pageOf(name, { after: "guarded" }));
}
