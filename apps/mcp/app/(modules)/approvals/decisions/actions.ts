"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../../auth/clerk";
import {
  answer,
  drop,
  type Outcome,
  type Said,
  tryAgain,
} from "../../../../decisions/decide";
import { attempt } from "../../../../server/attempt";
import type { NotSaved } from "./outcome";

/** Does what the owner pressed. Then the decision's own page shows what became of it. */
async function press(
  userId: string,
  form: FormData,
  act: (userId: string, id: string) => Promise<Outcome>,
): Promise<never> {
  const id = z.uuid().parse(form.get("id"));
  let notSaved: NotSaved | undefined = "refused";
  await attempt(async () => {
    const outcome = await act(userId, id);
    notSaved = outcome === "changed" ? outcome : undefined;
  }, "An answer to a decision");
  // The frame counts what waits, and otherwise stays as it is.
  revalidatePath("/", "layout");
  redirect(`/approvals/${id}${notSaved ? `?notSaved=${notSaved}` : ""}`);
}

const say = (userId: string, form: FormData, said: Said) =>
  press(userId, form, (userId, id) =>
    answer(userId, id, String(form.get("seen")), said),
  );

export async function sayYes(form: FormData) {
  await say(await requireOwner(), form, { answer: "yes" });
}

export async function choose(form: FormData) {
  const choice = String(form.get("choice"));
  await say(await requireOwner(), form, { answer: "choice", choice });
}

export async function sayNo(form: FormData) {
  const why = String(form.get("why") ?? "");
  await say(await requireOwner(), form, { answer: "no", why });
}

export async function tryItAgain(form: FormData) {
  await press(await requireOwner(), form, tryAgain);
}

export async function dropIt(form: FormData) {
  await press(await requireOwner(), form, drop);
}
