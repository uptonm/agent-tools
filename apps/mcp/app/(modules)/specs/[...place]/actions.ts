"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwner } from "../../../../auth/clerk";
import { record } from "../../../../decisions/ask";
import { accept, open } from "../../../../repo-texts/read";
import { reviewSnapshot, SPEC_ACCEPTED } from "../../../../repo-texts/review";
import type { PutBack } from "../../../../repo-texts/save";
import {
  lookAtSpecs,
  putSpecBack,
  specsOf,
} from "../../../../repo-texts/specs";
import { attempt } from "../../../../server/attempt";
import { compare } from "../../../../texts/compare";
import { nextSpecReview } from "../review-queue";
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
  act: (place: string, blob: string | null) => Promise<PutBack>,
): Promise<Pressed> {
  const blob = textIn(form, "blob") || null;
  let done: PutBack = false;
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
  const pressed = await press(form, "Putting a spec back", (...seen) =>
    putSpecBack(userId, ...seen),
  );
  if (!pressed.problem && !pressed.ending && !pressed.needless) {
    redirect(await nextSpecReview(userId, textIn(form, "place")));
  }
  return pressed;
}

/** What's in the repo is what the owner approves. Nothing is saved there. */
export async function acceptIt(_: Pressed, form: FormData): Promise<Pressed> {
  const userId = await requireOwner();
  if (textIn(form, "read") !== "yes")
    return { problem: "Confirm that you read the diff." };
  const place = textIn(form, "place");
  const shelf = specsOf(userId);
  let accepted: string | undefined;
  const tried = await attempt(async () => {
    const previous = await open(shelf, "owner", place);
    if (!previous) return;
    await lookAtSpecs(userId, { only: previous.repoId, mustRead: true });
    const spec = await open(shelf, "owner", place);
    const shown = spec && reviewSnapshot(spec);
    if (!spec || !shown || shown.version !== textIn(form, "version")) return;
    const { before, after } = shown.details ?? {};
    if (
      before === undefined ||
      after === undefined ||
      compare(before, after).missing
    )
      return;
    accepted = await record(
      userId,
      { kind: SPEC_ACCEPTED, about: shown.version, shown, accepted: true },
      (transaction) =>
        accept(shelf, place, spec.blob, {
          previous: spec.approvedBlob,
          commit: spec.changedIn,
          transaction,
        }),
    );
  }, "Accepting a spec");
  revalidatePath("/", "layout");
  if (!tried.ok) return { problem: tried.error.message };
  if (!accepted)
    return {
      problem:
        "It has changed since you opened this page. Look at the diff again.",
    };
  redirect(await nextSpecReview(userId, place));
}
