"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import {
  addFirstPresets,
  addPreset,
  changePreset,
  deletePreset,
  findPreset,
} from "../../../../db/presets";
import { readLevels } from "../levels";
import { NAME_TAKEN, readAbout } from "./words";

const readId = (form: FormData) => z.uuid().parse(form.get("id"));

function goBack(): never {
  revalidatePath("/agents", "layout");
  redirect("/agents");
}

/** Saves a new one, or an ID's changes. Returns what's wrong, and otherwise goes back to the list. */
export async function savePreset(
  _before: string | undefined,
  form: FormData,
): Promise<string | undefined> {
  const userId = await requireOwner();
  const id = form.has("id") ? readId(form) : undefined;
  const levels = readLevels(form);
  const about = readAbout(form);
  if (typeof about === "string") return about;
  const before = id && (await findPreset(userId, id));
  if (id && !before) return "This preset is gone. Somebody deleted it.";
  // What this server doesn't offer isn't on the page, and stays as it was.
  const kept = before ? before.levels : [];
  const preset = { ...about, levels: new Map([...kept, ...levels]) };
  const saved = await (id
    ? changePreset(userId, id, preset)
    : addPreset(userId, preset));
  if (saved === "name taken") return NAME_TAKEN;
  goBack();
}

export async function removePreset(form: FormData) {
  await deletePreset(await requireOwner(), readId(form));
  goBack();
}

/** The four that come with Agent Tools. One whose name is in use stays away. */
export async function bringBack() {
  await addFirstPresets(await requireOwner());
  revalidatePath("/agents", "layout");
}
