import { z } from "zod";
import { LIBRARY_CATEGORIES } from "../operations/library";
import { MUTE_STATES } from "../operations/volume";

/** Inputs that several tools share, so they read the same everywhere. */

export const text = () => z.string().trim().min(1);

export const room = text().describe(
  "The room's exact name, in any case. sonos_list_players has them.",
);

export const groupRoom = text().describe(
  "The exact name of any room in the group, in any case.",
);

export const optionalRoom = text()
  .optional()
  .describe(
    "The exact name of any room in the group. Can be left out when there is only one group.",
  );

export const level = z.int().min(0).max(100).describe("From 0 to 100.");

export const muteState = z
  .enum(MUTE_STATES)
  .default("toggle")
  .describe("Whether to mute.");

/** `on` or `off`, because the CLI has no flag for "no". */
export const onOff = (what: string) =>
  z
    .enum(["on", "off"])
    .transform((value) => value === "on")
    .optional()
    .describe(what);

export const paging = {
  limit: z
    .int()
    .min(1)
    .max(1000)
    .default(100)
    .describe("How many to return at most."),
  start: z.int().min(0).default(0).describe("How many to skip."),
};

export const category = z
  .enum(LIBRARY_CATEGORIES)
  .describe("Which part of the music library.");

export const alarmId = z
  .int()
  .min(0)
  .describe("The alarm's number, from sonos_list_alarms.");

export const uri = text().describe(
  "What to play: a link to a sound or stream, a Spotify track's link or URI, or a URI from Sonos.",
);

export const spotifyAccount = z
  .int()
  .min(0)
  .optional()
  .describe(
    "Which Spotify account plays it, from sonos_list_spotify_accounts. Only needed when there are several.",
  );

/** For tools that change only what they're sent. */
export const hasChanges = ({ room: _, ...changes }: Record<string, unknown>) =>
  Object.values(changes).some((value) => value !== undefined);
