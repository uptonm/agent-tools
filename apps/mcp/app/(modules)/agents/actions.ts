"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import {
  allowAgent,
  disconnectAgent,
  resetLevels,
  setLevels,
  setToolList,
} from "../../../db/agents";
import { readLevels, readToolList } from "./levels";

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

/** The form only says which agent. What it gets is worked out when the press arrives. */
export async function allow(form: FormData) {
  await allowAgent(await requireOwner(), idIn(form));
  show();
}

export async function reset(form: FormData) {
  await resetLevels(await requireOwner(), idIn(form));
  show();
}

export async function disconnect(form: FormData) {
  await disconnectAgent(await requireOwner(), idIn(form));
  show();
}
