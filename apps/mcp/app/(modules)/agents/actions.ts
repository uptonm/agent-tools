"use server";

import { partsOf } from "@agent-tools/internal";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { change, NOTHING, onlyFor } from "../../../access/permissions";
import { requireOwner } from "../../../auth/clerk";
import { offeredToolboxes } from "../../../calls/run-tool";
import {
  allowAgent,
  changePermissions,
  disconnectAgent,
  findAgent,
  resetPermissions,
  setToolList,
} from "../../../db/agents";
import { pauseAgents, resumeAgents } from "../../../db/pause";
import { addPreset, findPreset } from "../../../db/presets";
import { withdrawEmpty } from "../../../suggestions/withdraw";
import { goOnAfterPause, tellClock } from "../../../work/silence";
import { readChanges, readToolList } from "./permissions";
import { NAME_TAKEN, readAbout } from "./presets/words";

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

/**
 * Gives what the form shows, as it is there: a preset that changed since
 * doesn't count. What the form doesn't name is off.
 */
export async function allow(form: FormData) {
  const userId = await requireOwner();
  const agentId = idIn(form);
  const changes = readChanges(form);
  if (changes.length === 0) throw new Error("The form has no settings.");
  const permissions = change(NOTHING, ...changes);
  await withdrawEmpty(await allowAgent(userId, agentId, permissions));
  show();
}

/** The form only says which agent and which preset. Says whether there still is such a preset. */
export async function startOver(form: FormData): Promise<boolean> {
  const userId = await requireOwner();
  const agentId = idIn(form);
  const preset = await findPreset(userId, z.uuid().parse(form.get("presetId")));
  if (preset) {
    // What the page doesn't show stays off, as when an agent is let in.
    const shown = (await offeredToolboxes(userId)).flatMap(partsOf);
    const permissions = onlyFor(shown, preset.permissions);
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
  // None of them could speak up meanwhile, so none loses its task for that.
  // First, so that nothing finds one quiet in between.
  await goOnAfterPause(userId);
  await resumeAgents(userId);
  show();
}

export async function disconnect(form: FormData) {
  await withdrawEmpty(await disconnectAgent(await requireOwner(), idIn(form)));
  // A task that it held is free again, and Linear doesn't know yet.
  await tellClock();
  show();
}
