"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { change, NOTHING } from "../../../../access/permissions";
import { requireOwner } from "../../../../auth/clerk";
import { offeredConnectors } from "../../../../calls/offered";
import {
  addFirstPresets,
  addPreset,
  changePreset,
  deletePreset,
  findPreset,
} from "../../../../db/presets";
import { apiPresetOf, PRESET_CHANGED } from "../api-preset";
import { readChanges } from "../permissions";
import { NAME_TAKEN, readAbout } from "./words";

const readId = (form: FormData) => z.uuid().parse(form.get("id"));

function goBack(): never {
  revalidatePath("/agents", "layout");
  redirect("/agents/connect");
}

/** Saves a new one, or an ID's changes. Returns what's wrong, and otherwise goes back to the list. */
export async function savePreset(
  _before: string | undefined,
  form: FormData,
): Promise<string | undefined> {
  const userId = await requireOwner();
  const id = form.has("id") ? readId(form) : undefined;
  const changes = readChanges(form);
  const about = readAbout(form);
  if (typeof about === "string") return about;
  const before = id ? await findPreset(userId, id) : undefined;
  if (id && !before) return "This preset is gone. Somebody deleted it.";
  // On an edit the form leaves existing API settings as they were.
  let base = before?.permissions ?? NOTHING;
  if (!id && form.has("presetId")) {
    const start = await findPreset(
      userId,
      z.uuid().parse(form.get("presetId")),
    );
    if (!start) return PRESET_CHANGED;
    const api = await apiPresetOf(
      await offeredConnectors(userId),
      start.permissions,
    );
    if (api.snapshot !== form.get("presetApi")) return PRESET_CHANGED;
    base = api.permissions;
  }
  const permissions = change(base, ...changes);
  const preset = { ...about, permissions };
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
