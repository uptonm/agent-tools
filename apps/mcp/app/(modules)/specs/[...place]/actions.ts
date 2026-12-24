"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { accept } from "../../../../repo-texts/read";
import { putSpecBack, specsOf } from "../../../../repo-texts/specs";
import { attempt } from "../../../../server/attempt";
import type { Proposed } from "../../../../suggestions/home";
import { type Pressed, pressedOf } from "./pressed";

/** Empty when the form doesn't have it. */
function textIn(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/** Runs one of the two for what the owner saw. */
async function press(
  form: FormData,
  what: string,
  act: (place: string, blob: string | null) => Promise<boolean | Proposed>,
): Promise<Pressed> {
  const blob = textIn(form, "blob") || null;
  let done: boolean | Proposed = false;
  const tried = await attempt(async () => {
    done = await act(textIn(form, "place"), blob);
  }, what);
  // Also when it didn't work: something else may be there by now.
  revalidatePath("/specs", "layout");
  return tried.ok ? pressedOf(done) : { problem: tried.error.message };
}

/** Makes the file in the repo what the owner last approved. */
export async function putItBack(_: Pressed, form: FormData): Promise<Pressed> {
  const userId = await requireOwner();
  return press(form, "Putting a spec back", (...seen) =>
    putSpecBack(userId, ...seen),
  );
}

/** What's in the repo is what the owner approves. Nothing is saved there. */
export async function acceptIt(_: Pressed, form: FormData): Promise<Pressed> {
  const userId = await requireOwner();
  const pressed = await press(form, "Accepting a spec", (...seen) =>
    accept(specsOf(userId), ...seen),
  );
  // One that was deleted has no page any more.
  if (!pressed.problem && !textIn(form, "blob")) redirect("/specs");
  return pressed;
}
