import { z } from "zod";
import {
  change,
  NOTHING,
  onlyFor,
  type Permissions,
} from "../../../access/permissions";
import { offeredToolboxes } from "../../../calls/run-tool";
import { findPreset } from "../../../db/presets";
import { isOwn } from "../../../toolboxes";
import { apiPresetSnapshot } from "./api-preset";
import { readChanges } from "./permissions";

/**
 * What an agent starts with, for each page that lets one in: what the form
 * shows, as it is there, and what the preset next to it gives of the services'
 * APIs. What neither names is off. Throws when that part of the preset changed
 * since the page was opened.
 */
export async function startWith(
  userId: string,
  form: FormData,
): Promise<Permissions> {
  const changes = readChanges(form);
  if (changes.length === 0) throw new Error("The form has no settings.");
  const presetId = form.get("presetId");
  if (!presetId) return change(NOTHING, ...changes);
  const preset = await findPreset(userId, z.uuid().parse(presetId));
  if (
    !preset ||
    apiPresetSnapshot(preset.permissions) !== form.get("presetApi")
  ) {
    throw new Error("The preset changed. Open the page again.");
  }
  const services = (await offeredToolboxes(userId))
    .filter((toolbox) => !isOwn(toolbox))
    .map(({ service }) => service);
  return change(onlyFor([], preset.permissions, services), ...changes);
}
