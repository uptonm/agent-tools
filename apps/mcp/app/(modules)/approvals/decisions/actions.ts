"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import { SPECS } from "../../../../db/repo-texts";
import {
  answer,
  drop,
  dropUnreadable,
  type Outcome,
  type Said,
  tryAgain,
} from "../../../../decisions/decide";
import { findKind } from "../../../../decisions/look";
import { withdrawAsOwner } from "../../../../decisions/withdraw";
import { attempt } from "../../../../server/attempt";
import { nextSpecReview } from "../../specs/review-queue";
import { nextApproval } from "../next";
import type { NotSaved } from "./outcome";

/** Does what the owner pressed. Then the decision's own page shows what became of it. */
async function press(
  userId: string,
  form: FormData,
  act: (userId: string, id: string) => Promise<Outcome>,
  advances = false,
): Promise<never> {
  const { data: id } = z.uuid().safeParse(form.get("id"));
  if (!id) notFound();
  let notSaved: NotSaved | undefined = "refused";
  let saved = false;
  await attempt(async () => {
    const outcome = await act(userId, id);
    notSaved = outcome === "changed" ? outcome : undefined;
    saved = outcome === "answered" || outcome === "done";
  }, "An answer to a decision");
  // The frame counts what waits, and otherwise stays as it is.
  revalidatePath("/", "layout");
  if (advances && saved) {
    redirect(
      (await findKind(userId, id)) === SPECS.kind
        ? await nextSpecReview(userId, id)
        : await nextApproval(userId, id),
    );
  }
  redirect(`/approvals/${id}${notSaved ? `?notSaved=${notSaved}` : ""}`);
}

/** Empty when the form doesn't have it. */
function textIn(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

const say = (userId: string, form: FormData, said: Said) =>
  press(
    userId,
    form,
    async (userId, id) => {
      if (
        said.answer !== "no" &&
        textIn(form, "read") !== "yes" &&
        (await findKind(userId, id)) === SPECS.kind
      )
        return "changed";
      return answer(userId, id, textIn(form, "seen"), said);
    },
    true,
  );

export async function takeBack(form: FormData) {
  await press(await requireOwner(), form, (userId, id) =>
    withdrawAsOwner(userId, id, textIn(form, "seen"), textIn(form, "why")),
  );
}

export async function sayYes(form: FormData) {
  await say(await requireOwner(), form, { answer: "yes" });
}

export async function choose(form: FormData) {
  // Nothing was picked when it's empty, and that's none of the answers.
  const choice = textIn(form, "choice");
  await say(await requireOwner(), form, { answer: "choice", choice });
}

export async function sayNo(form: FormData) {
  const why = textIn(form, "why");
  await say(await requireOwner(), form, { answer: "no", why });
}

export async function tryItAgain(form: FormData) {
  await press(await requireOwner(), form, tryAgain);
}

export async function dropIt(form: FormData) {
  await press(await requireOwner(), form, drop);
}

export async function dropUnread(form: FormData) {
  await press(await requireOwner(), form, dropUnreadable);
}
