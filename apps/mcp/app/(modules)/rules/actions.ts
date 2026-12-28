"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../auth/clerk";
import { accept, lookAtRules, pickRepo, putItBack } from "../../../rules/rules";
import { attempt } from "../../../server/attempt";
import { type Pressed, pressedOf } from "../specs/[...place]/pressed";

/** Empty when the form doesn't have it. */
function textIn(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

export async function takeRepo(
  _: { problem?: string },
  form: FormData,
): Promise<{ problem?: string }> {
  const userId = await requireOwner();
  const tried = await attempt(
    () => pickRepo(userId, Number(textIn(form, "repo"))),
    "Picking the repo of the rules",
  );
  revalidatePath("/rules");
  if (!tried.ok) return { problem: tried.error.message };
  redirect("/rules");
}

export async function lookAgain(): Promise<void> {
  const userId = await requireOwner();
  await attempt(
    () => lookAtRules(userId, { isNow: true }),
    "A look at the rules repo",
  );
  revalidatePath("/rules");
}

/** What's in the repo is what the owner accepts. Nothing is saved there. */
export async function acceptIt(_: Pressed, form: FormData): Promise<Pressed> {
  const userId = await requireOwner();
  if (textIn(form, "read") !== "yes")
    return { problem: "Confirm that you read the diff." };
  let problem: string | undefined;
  const tried = await attempt(async () => {
    problem = await accept(
      userId,
      textIn(form, "path"),
      textIn(form, "version"),
    );
  }, "Accepting a rule or a skill");
  revalidatePath("/rules");
  if (!tried.ok) return { problem: tried.error.message };
  return problem ? { problem } : {};
}

/** Makes the file in the repo what the owner last accepted. */
export async function putBackIt(_: Pressed, form: FormData): Promise<Pressed> {
  const userId = await requireOwner();
  let pressed: Pressed = {};
  const tried = await attempt(async () => {
    const blob = textIn(form, "blob") || null;
    pressed = pressedOf(await putItBack(userId, textIn(form, "path"), blob));
  }, "Putting a rule or a skill back");
  revalidatePath("/rules");
  return tried.ok ? pressed : { problem: tried.error.message };
}
