"use server";

import { partsOf } from "@agent-tools/internal";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { offeredConnectors } from "../../../calls/offered";
import {
  allowAgent,
  disconnectAgent,
  findAgent,
  resetLevels,
  setLevels,
  setToolList,
} from "../../../db/agents";
import { pauseAgents, resumeAgents } from "../../../db/pause";
import { addPreset, findPreset } from "../../../db/presets";
import { readLevels, readToolList } from "./levels";
import { NAME_TAKEN, readAbout } from "./presets/words";

const idIn = (form: FormData) => z.uuid().parse(form.get("id"));

/** A level also shows on the connector's page, and can take requests out of the count in the frame. */
const show = () => revalidatePath("/", "layout");

export async function choose(form: FormData) {
  const userId = await requireOwner();
  // All of it before the first change, so a refused form changes nothing.
  const agentId = idIn(form);
  const levels = readLevels(form);
  const toolList = readToolList(form);
  if (levels.length > 0) await setLevels(userId, agentId, levels);
  if (toolList) await setToolList(userId, agentId, toolList);
  show();
}

/**
 * Gives the levels that the form shows, as they are there: a preset that
 * changed since doesn't count. What the form doesn't name is off.
 */
export async function allow(form: FormData) {
  const userId = await requireOwner();
  const agentId = idIn(form);
  const levels = readLevels(form);
  if (levels.length === 0) throw new Error("The form has no levels.");
  await allowAgent(userId, agentId, new Map(levels));
  show();
}

/** The form only says which agent and which preset. Says whether there still is such a preset. */
export async function startOver(form: FormData): Promise<boolean> {
  const userId = await requireOwner();
  const agentId = idIn(form);
  const preset = await findPreset(userId, z.uuid().parse(form.get("presetId")));
  if (preset) {
    // What the page doesn't show stays off, as when an agent is let in.
    const shown = (await offeredConnectors(userId)).flatMap(partsOf);
    const levels = shown.map(
      ({ id }) => [id, preset.levels.get(id) ?? "off"] as const,
    );
    await resetLevels(userId, agentId, new Map(levels));
  }
  show();
  return preset !== undefined;
}

/** The form only says which agent, and what to call its levels. Returns what's wrong with that. */
export async function saveAsPreset(
  form: FormData,
): Promise<string | undefined> {
  const userId = await requireOwner();
  const agentId = idIn(form);
  const about = readAbout(form);
  if (typeof about === "string") return about;
  const agent = await findAgent(userId, agentId);
  if (!agent || agent.isWaiting) throw new Error("The agent isn't in.");
  const { levels } = agent;
  const saved = await addPreset(userId, { ...about, levels });
  if (saved === "name taken") return NAME_TAKEN;
  show();
}

export async function pause() {
  await pauseAgents(await requireOwner());
  show();
}

export async function resume() {
  await resumeAgents(await requireOwner());
  show();
}

export async function disconnect(form: FormData) {
  await disconnectAgent(await requireOwner(), idIn(form));
  show();
}
