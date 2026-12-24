import { z } from "zod";
import type { SpotifyClient } from "../client";
import { deviceSchema } from "./devices";
import { trackSchema } from "./track";

const episodeSchema = z
  .object({
    type: z.literal("episode"),
    id: z.string(),
    name: z.string(),
    show: z.object({ name: z.string() }).optional(),
    duration_ms: z.number().optional(),
  })
  .transform((episode) => ({
    kind: "episode" as const,
    id: episode.id,
    uri: `spotify:episode:${episode.id}`,
    title: episode.name,
    show: episode.show?.name,
    durationMs: episode.duration_ms,
  }));

/** A file on the owner's computer has no ID, and an advertisement is null. */
const localSchema = z
  .object({ id: z.null().optional(), name: z.string().default("(no name)") })
  .transform(({ name }) => ({ kind: "local file" as const, title: name }));

const playableSchema = z.union([episodeSchema, trackSchema, localSchema]);

/** Without it, Spotify sends a podcast as nothing at all. */
const WITH_EPISODES = { additional_types: "track,episode" };

/** Spotify answers with nothing when nothing was played for a while. */
const playbackSchema = z
  .object({
    is_playing: z.boolean().default(false),
    progress_ms: z.number().nullish(),
    item: playableSchema.nullish(),
    device: deviceSchema.optional(),
    context: z.object({ uri: z.string().optional() }).nullish(),
    shuffle_state: z.boolean().optional(),
    repeat_state: z.string().optional(),
  })
  .optional()
  .transform((playback) => ({
    isPlaying: playback?.is_playing ?? false,
    item: playback?.item ?? null,
    progressMs: playback?.progress_ms ?? null,
    device: playback?.device ?? null,
    /** The album, artist or playlist that it's played from. */
    from: playback?.context?.uri ?? null,
    shuffle: playback?.shuffle_state,
    repeat: playback?.repeat_state,
  }));

export const getPlayback = (client: SpotifyClient) =>
  client.get("/me/player", WITH_EPISODES, playbackSchema);

const queueSchema = z
  .object({
    currently_playing: playableSchema.nullish(),
    queue: z.array(playableSchema.nullable()).default([]),
  })
  .transform(({ currently_playing, queue }) => ({
    playing: currently_playing ?? null,
    next: queue.flatMap((item) => item ?? []),
  }));

export const getQueue = (client: SpotifyClient) =>
  client.get("/me/player/queue", {}, queueSchema);
