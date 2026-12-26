import { z } from "zod";
import { change, NOTHING, type Permissions } from "../../../access/permissions";
import { offeredConnectors } from "../../../calls/offered";
import { findPreset } from "../../../db/presets";
import { apiPresetOf } from "./api-preset";
import { readChanges } from "./permissions";

/**
 * What an agent starts with, for each page that lets one in: what the form
 * shows, as it is there, and what the preset next to it gives of the services'
 * APIs. What neither names is off. Returns nothing if that part of the preset
 * changed since the page was opened.
 */
export async function startWith(
  userId: string,
  form: FormData,
): Promise<Permissions | undefined> {
  const changes = readChanges(form);
  if (changes.length === 0) throw new Error("The form has no settings.");
  const presetId = form.get("presetId");
  if (!presetId) return change(NOTHING, ...changes);
  const preset = await findPreset(userId, z.uuid().parse(presetId));
  if (!preset) return undefined;
  const api = await apiPresetOf(
    await offeredConnectors(userId),
    preset.permissions,
  );
  if (api.snapshot !== form.get("presetApi")) return undefined;
  return change(api.permissions, ...changes);
}
