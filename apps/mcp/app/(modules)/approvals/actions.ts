"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  alwaysAllow,
  answerQuestion,
  approve,
  type Decision,
  deny,
} from "../../../approvals/decide";
import { requireOwner } from "../../../auth/clerk";
import { lookSoon } from "../../../queue/look";
import { attempt } from "../../../server/attempt";
import { nextApproval } from "./next";
import type { NotRun } from "./outcome";

const idIn = (form: FormData) => z.uuid().parse(form.get("id"));

/**
 * To the request's own page, which looks up what became of it. A worker of
 * the queue that waits for this answer hears of it now, and not with the net.
 */
async function show(
  userId: string,
  id: string,
  notRun?: NotRun,
): Promise<never> {
  lookSoon(userId);
  // The frame counts what waits, and otherwise stays as it is.
  revalidatePath("/", "layout");
  redirect(
    notRun
      ? `/approvals/${id}?notRun=${notRun}`
      : await nextApproval(userId, id),
  );
}

/** Whoever calls it has checked that it's the owner. */
async function runBy(
  decide: (userId: string, id: string, seen: string) => Promise<Decision>,
  userId: string,
  form: FormData,
): Promise<never> {
  const id = idIn(form);
  let notRun: NotRun | undefined = "refused";
  // When it can't be described any more, the page shows why.
  await attempt(async () => {
    const { status } = await decide(userId, id, String(form.get("seen")));
    notRun = status === "changed" || status === "paused" ? status : undefined;
    if (status === "waiting") notRun = "askedAgain";
    if (status === "expired" || status === "cancelled") notRun = "refused";
  });
  return show(userId, id, notRun);
}

export async function approveRequest(form: FormData) {
  await runBy(approve, await requireOwner(), form);
}

/** The form only says which request. Which agent and which tool, the request itself says. */
export async function alwaysAllowRequest(form: FormData) {
  await runBy(alwaysAllow, await requireOwner(), form);
}

/** One of the choices that the service itself offers. */
export async function answerRequest(form: FormData) {
  const userId = await requireOwner();
  const id = idIn(form);
  const [seen, choice] = [form.get("seen"), form.get("choice")].map(String);
  let notRun: NotRun | undefined = "refused";
  await attempt(async () => {
    const { status } = await answerQuestion(
      userId,
      id,
      seen ?? "",
      choice ?? "",
    );
    notRun = status === "changed" || status === "paused" ? status : undefined;
    if (status === "waiting") notRun = "askedAgain";
    if (status === "expired" || status === "cancelled") notRun = "refused";
  });
  return show(userId, id, notRun);
}

export async function denyRequest(form: FormData) {
  const userId = await requireOwner();
  const id = idIn(form);
  const { status } = await deny(userId, id);
  return show(userId, id, status === "denied" ? undefined : "refused");
}
