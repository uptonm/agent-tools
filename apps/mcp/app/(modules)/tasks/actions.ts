"use server";

import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireOwner } from "../../../auth/clerk";
import { attempt } from "../../../server/attempt";
import { ChangedSince, dropIt, sayYes } from "../../../work/yes";
import type { NotSaved } from "./view";

// What the owner presses on a task that an agent added or rewrote. Only
// these give their yes, with their own sign-in: no tool does.

/** Linear's ID of the issue that a form is about. */
function issueIn(form: FormData): string {
  const { data: issue } = z.uuid().safeParse(form.get("issue"));
  if (!issue) notFound();
  return issue;
}

/** Does what the owner pressed. Then the page shows what's there now. */
async function press(act: () => Promise<void>): Promise<never> {
  let notSaved: NotSaved | undefined = "refused";
  await attempt(async () => {
    try {
      await act();
      notSaved = undefined;
    } catch (error) {
      if (!(error instanceof ChangedSince)) throw error;
      notSaved = "changed";
    }
  }, "An answer to a suggested task");
  // The frame counts what can't move, and the task may be one of those now.
  revalidatePath("/", "layout");
  redirect(`/tasks${notSaved ? `?notSaved=${notSaved}` : ""}`);
}

/** Yes to a task as the page showed it: its words, and when it was loaded. */
export async function sayYesTo(form: FormData) {
  const userId = await requireOwner();
  const issue = issueIn(form);
  const seen = z
    .object({ at: z.coerce.date(), version: z.string().min(1) })
    .safeParse({ at: form.get("at"), version: form.get("version") });
  if (!seen.success) notFound();
  await press(() => sayYes(userId, issue, seen.data));
}

/** The task is canceled in Linear. */
export async function dropTask(form: FormData) {
  const userId = await requireOwner();
  const issue = issueIn(form);
  await press(() => dropIt(userId, issue));
}
