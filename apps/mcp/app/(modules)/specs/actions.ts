"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "../../../auth/clerk";
import { acceptFirst } from "../../../repo-texts/read";
import { specsOf } from "../../../repo-texts/specs";
import { attempt } from "../../../server/attempt";
import { count } from "../../../texts/hidden";

/** Accepts what came with the first look at a repo, as the page showed it. */
export async function acceptAll(
  _: { problem?: string },
  form: FormData,
): Promise<{ problem?: string }> {
  const userId = await requireOwner();
  // The ID of what's in it, and then its place, which can have spaces.
  const seen = form.getAll("seen").map((one) => {
    const [blob = "", ...place] = String(one).split(" ");
    return { blob, place: place.join(" ") };
  });
  let accepted = 0;
  const tried = await attempt(async () => {
    accepted = await acceptFirst(specsOf(userId), seen);
  }, "Accepting the specs of a repo");
  revalidatePath("/specs", "layout");
  if (!tried.ok) return { problem: tried.error.message };
  const missed = seen.length - accepted;
  if (missed === 0) return {};
  const [has, it] = missed === 1 ? ["has", "it's"] : ["have", "they're"];
  return {
    problem: `${count(missed, "spec")} ${has} changed since you opened this page, so ${it} not accepted.`,
  };
}
