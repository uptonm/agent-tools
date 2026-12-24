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

/** Only the owner gets here, with their own sign-in. Then the decision's own page shows what became of it. */
async function press(
  form: FormData,
  act: (userId: string, id: string) => Promise<Outcome>,
): Promise<never> {
  const userId = await requireOwner();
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

const say = (form: FormData, said: Said) =>
  press(form, (userId, id) =>
    answer(userId, id, String(form.get("seen")), said),
  );

export async function sayYes(form: FormData) {
  await say(form, { answer: "yes" });
}

export async function choose(form: FormData) {
  await say(form, { answer: "choice", choice: String(form.get("choice")) });
}

export async function sayNo(form: FormData) {
  await say(form, { answer: "no", why: String(form.get("why") ?? "") });
}

export async function tryItAgain(form: FormData) {
  await press(form, tryAgain);
}

export async function dropIt(form: FormData) {
  await press(form, drop);
}
