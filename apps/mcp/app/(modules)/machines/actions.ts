"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { pairPowerHelper, registerOverflow } from "../../../db/cordons";
import { revokeMachine } from "../../../db/machines";
import { saySeparate, takeBackSeparate } from "../../../db/separate";
import {
  cordonPlan,
  drainPlan,
  environmentId,
  machineName,
} from "../../../machines/cordon";
import {
  LONGEST_NAME,
  listOnMachines,
  pageOf,
} from "../../../machines/on-machines";
import {
  verifyWorkerMachine,
  workerMachines,
} from "../../../machines/worker-machines";
import { lookSoon } from "../../../queue/look";
import { disconnect as disconnectFor, endUnnamed } from "../agents/disconnect";

const idIn = (form: FormData) => z.uuid().parse(form.get("id"));
const idsIn = (form: FormData, name: string) =>
  z.array(z.uuid()).max(500).parse(form.getAll(name));

/** A sign-in that ends also takes requests out of the count in the frame. */
const show = () => revalidatePath("/", "layout");

/**
 * Ends a sign-in that the page showed as the owner's own or Home Connection's,
 * whatever it counts as by now. The page may be older than a press on Guard,
 * and then the sign-in is Unnamed's: so that ends too, by the same ID.
 * In this order, a Guard at the same moment finds it signed out, and leaves
 * nothing behind.
 */
async function endOwn(userId: string, id: string): Promise<void> {
  await revokeMachine(userId, id);
  await endUnnamed(userId, id);
}

/** Ends one sign-in of the owner's own, or Home Connection's. Nothing else ends with it. */
export async function revoke(form: FormData) {
  const userId = await requireOwner();
  await endOwn(userId, idIn(form));
  show();
}

/** Ends one sign-in that counts as Unnamed. Another one on the same machine stays. */
export async function signOutUnnamed(form: FormData) {
  const userId = await requireOwner();
  await endUnnamed(userId, idIn(form));
  show();
}

const nameIn = (form: FormData) =>
  z.string().min(1).max(LONGEST_NAME).parse(form.get("name"));

export async function setCordon(form: FormData) {
  const userId = await requireOwner();
  const name = machineName.parse(form.get("name"));
  const cordoned = z.enum(["yes", "no"]).parse(form.get("cordoned")) === "yes";
  const environment = environmentId.parse(form.get("environment"));
  await (await cordonPlan(userId, name, cordoned, environment)).apply();
  show();
}

export async function drainWorkerMachine(form: FormData) {
  const userId = await requireOwner();
  const name = machineName.parse(form.get("name"));
  const environment = environmentId.parse(form.get("environment"));
  await (await drainPlan(userId, name, environment)).apply();
  show();
}

export async function registerWorkerMachine(form: FormData) {
  const userId = await requireOwner();
  const environment = environmentId.parse(form.get("environment"));
  const capacity = z.coerce
    .number()
    .int()
    .min(1)
    .max(8)
    .parse(form.get("capacity"));
  const discovered = await workerMachines(userId);
  const primary = discovered.find((machine) => machine.primary);
  const linked = discovered.find(
    (machine) =>
      !machine.primary && machine.id === environment && machine.canStart,
  );
  if (!primary || !linked) redirect("/machines");
  const verified = await verifyWorkerMachine(userId, linked.id);
  await registerOverflow(userId, primary, verified, capacity);
  lookSoon(userId);
  show();
}

export async function savePowerHelper(form: FormData) {
  const userId = await requireOwner();
  const environment = environmentId.parse(form.get("environment"));
  const tokenHash = z
    .union([z.string().regex(/^[0-9a-f]{64}$/), z.literal("")])
    .parse(form.get("pairing"));
  await pairPowerHelper(userId, environment, tokenHash || null);
  lookSoon(userId);
  show();
}

const same = (one: readonly string[], other: readonly string[]) =>
  one.length === other.length && one.every((id) => other.includes(id));

/**
 * The owner's word that the agents on a machine are kept apart. It's about
 * what the page showed them: their own sign-ins there and its agents, by their
 * IDs. Nothing is saved when that isn't what's there now, when there's no
 * agent, or when an agent's CLI found something that speaks against it.
 */
export async function callSeparate(form: FormData) {
  const userId = await requireOwner();
  const name = nameIn(form);
  const [yours, agents] = [idsIn(form, "machine"), idsIn(form, "agent")];
  const { machines } = await listOnMachines(userId);
  const machine = machines.find((each) => each.name === name);
  const isAsShown =
    machine !== undefined &&
    machine.agents.length > 0 &&
    !machine.speaksAgainstSeparate &&
    same(
      yours,
      machine.yours.map(({ id }) => id),
    ) &&
    same(
      agents,
      machine.agents.map(({ id }) => id),
    );
  if (!isAsShown) redirect(pageOf(name, { after: "changed" }));
  await saySeparate(userId, yours);
  show();
}

/** Takes that word back, for the sign-ins that the page showed. */
export async function takeBackSeparateFor(form: FormData) {
  const userId = await requireOwner();
  await takeBackSeparate(userId, idsIn(form, "machine"));
  show();
}

/** Ends one agent's sign-in, as on its own page: what it asked for ends too. */
export async function disconnect(form: FormData) {
  const userId = await requireOwner();
  await disconnectFor(userId, idIn(form));
  show();
}

/**
 * Ends what the page listed, and nothing else: each by its ID, never by the
 * machine's name. So one that signed in since stays in, and the page says so.
 *
 * The owner's own sign-ins end first. They give everything, so they aren't
 * what's left when this stops halfway.
 */
export async function signOutEverything(form: FormData) {
  const userId = await requireOwner();
  // All of it before the first one ends, so a refused form changes nothing.
  const name = nameIn(form);
  const machines = idsIn(form, "machine");
  const unnamed = idsIn(form, "unnamed");
  const agents = idsIn(form, "agent");
  for (const id of machines) await endOwn(userId, id);
  for (const id of unnamed) await endUnnamed(userId, id);
  for (const id of agents) await disconnectFor(userId, id);
  show();
  redirect(pageOf(name, { after: "everything" }));
}
