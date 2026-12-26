"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { set, stopRun } from "../../../queue/overview";
import { askToStart } from "../../../queue/report";
import { attempt } from "../../../server/attempt";

// What the owner presses on the Tasks page, with their own sign-in. A plan
// isn't started here: the press puts it into Approvals, where its texts are.

/** A value of the form, or the page isn't there: the page never sends anything else. */
function read<Value>(
  form: FormData,
  name: string,
  as: z.ZodType<Value>,
): Value {
  const { data, success } = as.safeParse(form.get(name));
  if (!success) notFound();
  return data;
}

const id = z.string().min(1).max(200);

/** Does what the owner pressed. Then the page shows what's there now. */
async function press(act: () => Promise<unknown>): Promise<never> {
  const { ok } = await attempt(act, "A press on the Tasks page");
  redirect(ok ? "/tasks" : "/tasks?notSaved=1");
}

/**
 * Does what the owner set on the card "Queue". The page then shows what's
 * saved, where it is: a row that moved keeps the focus, which a new page would
 * take away. Only a page that says "that didn't work" is opened anew.
 */
async function save(act: () => Promise<unknown>): Promise<void> {
  const { ok } = await attempt(act, "A press on the Tasks page");
  if (!ok) redirect("/tasks?notSaved=1");
  const from = (await headers()).get("referer") ?? "";
  if (from.includes("notSaved")) redirect("/tasks");
  revalidatePath("/tasks");
}

/** Puts the plan in front of the owner, with every task's text, and opens it. */
export async function lookAtPlan(form: FormData) {
  const userId = await requireOwner();
  const plan = read(form, "plan", id);
  let decision: string | undefined;
  await attempt(async () => {
    decision = await askToStart(userId, { isOwner: true }, plan);
  }, "A look at a plan");
  redirect(decision ? `/approvals/${decision}` : "/tasks?notSaved=1");
}

export async function stop(form: FormData) {
  const userId = await requireOwner();
  const run = read(form, "run", z.uuid());
  await press(() => stopRun(userId, run));
}

export async function setWorkers(form: FormData) {
  const userId = await requireOwner();
  const workers = read(form, "workers", z.coerce.number().int().min(1).max(8));
  await save(() => set.workers(userId, workers));
}

export async function pickProject(form: FormData) {
  const userId = await requireOwner();
  const project = read(form, "project", id);
  const repo = read(form, "repo", z.string().max(200));
  await save(() => set.pick(userId, project, repo));
}

export async function unpickProject(form: FormData) {
  const userId = await requireOwner();
  const project = read(form, "project", id);
  await save(() => set.unpick(userId, project));
}

export async function addModel(form: FormData) {
  const userId = await requireOwner();
  const model = read(form, "model", id);
  await save(() => set.model(userId, model, true));
}

/** One place up or down. The model goes by its ID, so it moves in the order that's saved, whatever the page showed. */
export async function moveModel(form: FormData) {
  const userId = await requireOwner();
  const model = read(form, "model", id);
  const to = read(form, "to", z.enum(["up", "down"]));
  await save(() => set.move(userId, model, to));
}

export async function setEffort(form: FormData) {
  const userId = await requireOwner();
  const model = read(form, "model", id);
  const effort = read(form, "effort", z.string().max(50));
  await save(() => set.effort(userId, model, effort));
}

export async function removeModel(form: FormData) {
  const userId = await requireOwner();
  const model = read(form, "model", id);
  await save(() => set.model(userId, model, false));
}
