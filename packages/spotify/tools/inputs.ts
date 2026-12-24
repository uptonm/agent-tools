import { z } from "zod";

/** Inputs that several tools share, so they read the same everywhere. */

type Kind = "track" | "album" | "artist" | "playlist";

/** Takes an id, a `spotify:` URI or a share link, and gives the id. */
export const ref = (kind: Kind) => {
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

const split = (list: string) => list.split(/[\s,]+/).filter(Boolean);

/**
 * Takes several of these kinds, and gives their URIs. A track can also come as
 * its id alone when nothing else can.
 */
const uris = (kinds: readonly Kind[], most: number, what: string) => {
  const any = kinds.join("|");
  const form = new RegExp(
    `^(?:spotify:|https?://open\\.spotify\\.com/(?:intl-[a-z]+/)?)(${any})[:/]([A-Za-z0-9]{22})(?:[/?#].*)?$`,
  );
  const [only, ...others] = kinds;
  const isId = /^[A-Za-z0-9]{22}$/;
  const uriOf = (item: string) => {
    if (others.length === 0 && isId.test(item))
      return `spotify:${only}:${item}`;
    const [, kind, id] = form.exec(item) ?? [];
    return id && `spotify:${kind}:${id}`;
  };
  return z
    .string()
    .transform(split)
    .pipe(z.array(z.string()).min(1).max(most))
    .transform((items, context) =>
      items.map((item) => {
        const uri = uriOf(item);
        if (uri) return uri;
        context.addIssue({
          code: "custom",
          message: `Must be ${what}: a spotify: URI or an open.spotify.com link, with commas between several.`,
        });
        return z.NEVER;
      }),
    );
};

/** Spotify takes 100 at once. Each one is looked up for whoever approves it. */
const MOST_TRACKS = 50;

export const tracks = uris(["track"], MOST_TRACKS, "tracks").describe(
  `Up to ${MOST_TRACKS} tracks, with commas: their ids, spotify:track:<id> URIs, or share links.`,
);

/** The most that Spotify takes at once. */
const MOST_SAVED = 40;

export const savable = uris(
  ["track", "album", "artist"],
  MOST_SAVED,
  "tracks, albums or artists",
).describe(
  `Up to ${MOST_SAVED} tracks, albums or artists, with commas: spotify:<kind>:<id> URIs or share links.`,
);

export const toPlay = uris(
  ["track", "album", "artist", "playlist"],
  MOST_TRACKS,
  "tracks, or an album, an artist or a playlist",
)
  .refine(
    (items) =>
      items.length === 1 ||
      items.every((uri) => uri.startsWith("spotify:track:")),
    "Several can only be tracks.",
  )
  .describe(
    `One album, artist or playlist, or up to ${MOST_TRACKS} tracks with commas: spotify:<kind>:<id> URIs or share links.`,
  );

export const device = z
  .string()
  .trim()
  .min(1)
  .describe("A device's name or ID, from spotify_list_devices.");

/** For what's done where Spotify is in use, when nobody says where. */
export const anyDevice = device
  .optional()
  .describe(
    "A device's name or ID, from spotify_list_devices. The one that's in use by default.",
  );

/** For an `action`: " on Kitchen". */
export const onDevice = (device: string | undefined) =>
  device ? ` on ${device}` : "";

export const playlistName = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .describe("The playlist's name.");

/** Spotify shows it on one line, and refuses it with a line break. */
export const playlistDescription = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .regex(/^[^\r\n]*$/, "Must be a single line.")
  .describe("What it says under the name, on a single line.");

export const market = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{2}$/, "Must be a two-letter country code.")
  .default("US")
  .transform((code) => code.toUpperCase())
  .describe("The country to look in, as a two-letter code.");

/** For lists that are the user's own, so they're in the user's country. */
export const ownPage = {
  limit: z
    .int()
    .min(1)
    .max(50)
    .default(20)
    .describe("How many to return at most."),
  offset: z.int().min(0).default(0).describe("How many to skip first."),
};

export const page = { market, ...ownPage };
