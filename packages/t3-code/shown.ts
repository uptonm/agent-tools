import { pathPart } from "@agent-tools/internal";
import { z } from "zod";

// What our pages show of T3 Code. It comes from an address that somebody typed
// in, and most names were written by agents, so nothing of it is trusted.

const MOST_LETTERS = 200;

/** Cuts a long name, and never through the middle of an emoji. */
export const short = (name: string) =>
  name.slice(0, MOST_LETTERS).replace(/[\uD800-\uDBFF]$/, "");

/** A name or a title that a page shows. */
export const nameSchema = z.string().transform(short);

/**
 * Opens a thread in T3 Code's app, or in a browser. It's made here and never
 * taken from an answer, which could hold any link. T3 Code also sends another
 * one, for its own agents, that no browser can open.
 */
export const threadLink = (machineId: string, threadId: string) =>
  `https://app.t3.codes/threads/${pathPart(machineId)}/${pathPart(threadId)}`;
