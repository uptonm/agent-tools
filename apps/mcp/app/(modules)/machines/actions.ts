"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { disconnectAgent } from "../../../db/agents";
import { revokeMachine } from "../../../db/machines";
import { pageOf } from "./on-machines";

const idIn = (form: FormData) => z.uuid().parse(form.get("id"));
const idsIn = (form: FormData, name: string) =>
  z.array(z.uuid()).max(500).parse(form.getAll(name));

/** A sign-in that ends also takes requests out of the count in the frame. */
const show = () => revalidatePath("/", "layout");

/** Ends one sign-in of the owner's own, or Home Connection's. Nothing else ends with it. */
export async function revoke(form: FormData) {
  const userId = await requireOwner();
  await revokeMachine(userId, idIn(form));
  show();
}

/** Ends one agent's sign-in, as on its own page: what it asked for ends too. */
export async function disconnect(form: FormData) {
  const userId = await requireOwner();
  await disconnectAgent(userId, idIn(form));
  show();
}

/**
 * Ends what the page listed, and nothing else: each by its ID, never by the
 * machine's name. So one that signed in since stays in, and the page says so.
 */
export async function signOutEverything(form: FormData) {
  const userId = await requireOwner();
  // All of it before the first one ends, so a refused form changes nothing.
  const name = z.string().min(1).max(100).parse(form.get("name"));
  const machines = idsIn(form, "machine");
  const agents = idsIn(form, "agent");
  for (const id of agents) await disconnectAgent(userId, id);
  for (const id of machines) await revokeMachine(userId, id);
  show();
  redirect(pageOf(name, { after: "everything" }));
}
