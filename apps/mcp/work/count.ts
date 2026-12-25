import { cache } from "react";
import { savedCantMove } from "../db/work";

// The number on Tasks in the navigation: how many tasks can't move on their
// own. It's on every page, so it never asks Linear. It's what the last look at
// all tasks found, and `stuck.ts` saves that. This file has nothing but the
// read, so the navigation doesn't bring every tool along.

/** What a look found, or that it failed. */
type Found = { readonly cantMove: number | undefined } | "failed";

/** The look that the page of this request makes, if it makes one. */
const thisRequest = cache((): { look?: Promise<Found> } => ({}));

/**
 * The Tasks page calls this with its look before it waits for anything. The
 * navigation is drawn next to the page, in the same request, and would
 * otherwise show the number from before that look.
 */
export function showInNavigation<
  Look extends { readonly cantMove: number | undefined },
>(look: Promise<Look>): Promise<Look> {
  thisRequest().look = look.then(
    ({ cantMove }) => ({ cantMove }),
    () => "failed" as const,
  );
  return look;
}

/**
 * How many tasks can't move on their own, for the navigation. Undefined when
 * there's no number: before the first look, while there's nothing to count
 * from, and when it can't be read. Never throws, so every page still opens.
 */
export async function countCantMove(
  userId: string,
): Promise<number | undefined> {
  let saved: number | undefined;
  try {
    saved = await savedCantMove(userId);
  } catch {
    console.error("The number on Tasks couldn't be read.");
  }
  // By now the page has said whether it looks: it starts with that. What it
  // waits for here never fails.
  const found = await thisRequest().look;
  return found === undefined || found === "failed" ? saved : found.cantMove;
}
