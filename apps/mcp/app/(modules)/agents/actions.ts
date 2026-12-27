"use server";

import { partsOf } from "@agent-tools/internal";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { permissionsForShown } from "../../../access/permissions";
import { requireOwner } from "../../../auth/clerk";
import { offeredToolboxes } from "../../../calls/run-tool";
import {
  allowAgent,
  changePermissions,
  findAgent,
  resetPermissions,
  setAgentPaused,
  setToolList,
} from "../../../db/agents";
import { pauseAgents, resumeAgents, setSignInPause } from "../../../db/pause";
import { addPreset, findPreset } from "../../../db/presets";
import { lookSoon } from "../../../queue/look";
import { withdrawEmpty } from "../../../suggestions/withdraw";
import { apiPresetOf, PRESET_CHANGED } from "./api-preset";
import { disconnect as disconnectFor } from "./disconnect";
import { readChanges, readToolList } from "./permissions";
import { NAME_TAKEN, readAbout } from "./presets/words";
import { startWith } from "./start-with";

const idIn = (form: FormData) => z.uuid().parse(form.get("id"));

/** It also shows on the connector's page, and can take requests out of the count in the frame. */
const show = () => revalidatePath("/", "layout");

export async function choose(form: FormData) {
  const userId = await requireOwner();
  // All of it before the first change, so a refused form changes nothing.
  const agentId = idIn(form);
  const changes = readChanges(form);
  const toolList = readToolList(form);
  if (changes.length > 0) {
    await withdrawEmpty(await changePermissions(userId, agentId, ...changes));
  }
  if (toolList) await setToolList(userId, agentId, toolList);
  show();
}

/** Gives what the form shows: see `startWith`. */
export async function allow(form: FormData) {
  const userId = await requireOwner();
  const agentId = idIn(form);
  const permissions = await startWith(userId, form);
  if (!permissions) redirect(`/agents/${agentId}?problem=preset`);
  await withdrawEmpty(await allowAgent(userId, agentId, permissions));
  show();
}

/** Says whether the preset was applied, or what changed while the dialog was open. */
export async function startOver(
  form: FormData,
): Promise<boolean | typeof PRESET_CHANGED> {
  const userId = await requireOwner();
  const agentId = idIn(form);
  const preset = await findPreset(userId, z.uuid().parse(form.get("presetId")));
  if (preset) {
    // What the page doesn't show stays off, as when an agent is let in.
    const shown = await offeredToolboxes(userId);
    const api = await apiPresetOf(
      shown.filter((box) => "runsOn" in box),
      preset.permissions,
    );
    if (api.snapshot !== form.get("presetApi")) return PRESET_CHANGED;
    const { columns, tools } = permissionsForShown(
      shown.flatMap(partsOf),
      preset.permissions,
    );
    const permissions = {
      ...api.permissions,
      columns,
      tools: new Map([...tools, ...api.permissions.tools]),
    };
    await withdrawEmpty(await resetPermissions(userId, agentId, permissions));
  }
  show();
  return preset !== undefined;
}

/** The form only says which agent, and what to call what it may do. Returns what's wrong with that. */
export async function saveAsPreset(
  form: FormData,
): Promise<string | undefined> {
  const userId = await requireOwner();
  const agentId = idIn(form);
  const about = readAbout(form);
  if (typeof about === "string") return about;
  const agent = await findAgent(userId, agentId);
  if (!agent || agent.isWaiting) throw new Error("The agent isn't in.");
  const { permissions } = agent;
  const saved = await addPreset(userId, { ...about, permissions });
  if (saved === "name taken") return NAME_TAKEN;
  show();
}

export async function pause() {
  await pauseAgents(await requireOwner());
  show();
}

export async function resume() {
  const userId = await requireOwner();
  await resumeAgents(userId);
  // The queue goes on at once.
  lookSoon(userId);
  show();
}

export async function pauseSignIns(form: FormData) {
  const userId = await requireOwner();
  const action = z.enum(["pause", "resume"]).parse(form.get("pause"));
  await setSignInPause(userId, action === "pause");
  show();
}

export async function setPause(form: FormData) {
  const userId = await requireOwner();
  const action = z.enum(["pause", "resume"]).parse(form.get("pause"));
  await setAgentPaused(userId, idIn(form), action === "pause");
  show();
}

export async function disconnect(form: FormData) {
  await disconnectFor(await requireOwner(), idIn(form));
  show();
}
