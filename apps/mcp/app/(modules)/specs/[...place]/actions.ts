"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { linkToGitHub } from "../../../../decisions/ending";
import type { Ending } from "../../../../decisions/kind";
import { accept } from "../../../../repo-texts/read";
import { putSpecBack, specsOf } from "../../../../repo-texts/specs";
import { attempt } from "../../../../server/attempt";
import { endingOf, type Proposed } from "../../../../suggestions/home";

/** What came of a press, unless the mark is gone. */
export interface Pressed {
  readonly problem?: string;
  /** For what isn't in the repo yet. Never in the page's address, because anybody can make one of those. */
  readonly ending?: Ending;
}

/** Empty when the form doesn't have it. */
function textIn(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/** Runs one of the two for what the owner saw. */
async function press(
  form: FormData,
  what: string,
  act: (
    userId: string,
    place: string,
    blob: string | null,
  ) => Promise<boolean | Proposed>,
): Promise<Pressed> {
  const userId = await requireOwner();
  const blob = textIn(form, "blob") || null;
  let done: boolean | Proposed = false;
  const tried = await attempt(async () => {
    done = await act(userId, textIn(form, "place"), blob);
  }, what);
  // Also when it didn't work: something else may be there by now.
  revalidatePath("/specs", "layout");
  if (!tried.ok) return { problem: tried.error.message };
  return pressedOf(done);
}

function pressedOf(done: boolean | Proposed): Pressed {
  if (done === true) return {};
  if (done) {
    const { line, link } = endingOf(done);
    return { ending: { line, link: linkToGitHub(link) } };
  }
  return { problem: "It has changed since you opened this page." };
}

/** Makes the file in the repo what the owner last approved. */
export const putItBack = async (_: Pressed, form: FormData): Promise<Pressed> =>
  press(form, "Putting a spec back", putSpecBack);

/** What's in the repo is what the owner approves. Nothing is saved there. */
export async function acceptIt(_: Pressed, form: FormData): Promise<Pressed> {
  const pressed = await press(form, "Accepting a spec", (userId, ...rest) =>
    accept(specsOf(userId), ...rest),
  );
  // One that was deleted has no page any more.
  if (!pressed.problem && !textIn(form, "blob")) redirect("/specs");
  return pressed;
}
