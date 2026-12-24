import { z } from "zod";

/** Inputs that several tools share, so they read the same everywhere. */

/** Takes an id, a `spotify:` URI or a share link, and gives the id. */
export const ref = (kind: "track" | "album" | "artist" | "playlist") => {
  const form = new RegExp(
    `^(?:spotify:${kind}:|https?://open\\.spotify\\.com/(?:intl-[a-z]+/)?${kind}/)?([A-Za-z0-9]{22})(?:[/?#].*)?$`,
  );
  return z
    .string()
    .trim()
    .regex(
      form,
      `Must be a Spotify ${kind}: its 22-character id, spotify:${kind}:<id>, or its open.spotify.com link.`,
    )
    .transform((value) => form.exec(value)?.[1] ?? value)
    .describe(`The ${kind}'s id, spotify:${kind}:<id> URI, or share link.`);
};

export const market = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{2}$/, "Must be a two-letter country code.")
  .default("US")
  .transform((code) => code.toUpperCase())
  .describe("The country to look in, as a two-letter code.");

export const page = {
  market,
  limit: z
    .int()
    .min(1)
    .max(50)
    .default(20)
    .describe("How many to return at most."),
  offset: z.int().min(0).default(0).describe("How many to skip first."),
};
