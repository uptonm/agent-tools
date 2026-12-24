import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { Address, SonosClient } from "../../client";
import { load, seekToTrack, start } from "../play/playable";
import { changeCrossfade, changeMode, readPlayMode } from "../play-mode";
import { ifSupported } from "../players";
import { readPosition, readState } from "../transport";
import { changeVolume, readVolume } from "../volume";

export interface SavedState {
  uri: string;
  metadata: string;
  track: number;
  /** Null for a stream, which has no place to go back to. */
  position: string | null;
  state: string;
  volume: number;
  playMode: { mode: string; crossfade: boolean } | undefined;
}

const mediaSchema = z.object({
  CurrentURI: z.string(),
  CurrentURIMetaData: z.string(),
});

export async function saveState(
  client: SonosClient,
  speaker: Address,
): Promise<SavedState> {
  const [media, position, state, volume, playMode] = await Promise.all([
    client.call(speaker, "AVTransport", "GetMediaInfo", {}, mediaSchema),
    readPosition(client, speaker),
    readState(client, speaker),
    readVolume(client, speaker),
    ifSupported(readPlayMode(client, speaker)),
  ]);
  const isStream = [null, "0:00:00"].includes(position.TrackDuration);
  return {
    uri: media.CurrentURI,
    metadata: media.CurrentURIMetaData,
    track: position.Track,
    position: isStream ? null : position.RelTime,
    state,
    volume,
    playMode,
  };
}

/** Undefined when all is as it was. Otherwise what couldn't be put back. */
export type Restored =
  { lost: "sound" | "details"; reason: string } | undefined;

/** The first step that is refused, in the speaker's words. */
async function firstRefusal(
  steps: (() => Promise<void>)[],
): Promise<string | undefined> {
  for (const step of steps) {
    try {
      await step();
    } catch (error) {
      if (error instanceof ToolError) return error.message;
      throw error;
    }
  }
  return undefined;
}

/**
 * Puts back what was on. Without the volume or the music the room is worse
 * off than before. Without the rest it's one tap in the app.
 */
export async function restoreState(
  client: SonosClient,
  speaker: Address,
  saved: SavedState,
): Promise<Restored> {
  const { uri, metadata, track, position, playMode } = saved;
  const sound = await firstRefusal([
    () => changeVolume(client, speaker, saved.volume),
    async () => {
      if (uri) await load(client, speaker, uri, metadata);
    },
  ]);
  if (sound) return { lost: "sound", reason: sound };

  // Back in its group, the coordinator decides the rest.
  if (!uri || uri.startsWith("x-rincon:")) return undefined;

  const steps: (() => Promise<void>)[] = [];
  if (uri.startsWith("x-rincon-queue:") && track > 0) {
    steps.push(() => seekToTrack(client, speaker, track));
  }
  if (playMode) {
    steps.push(
      () => changeMode(client, speaker, playMode.mode),
      () => changeCrossfade(client, speaker, playMode.crossfade),
    );
  }
  if (position && position !== "0:00:00") {
    steps.push(() =>
      client.tell(speaker, "AVTransport", "Seek", {
        Unit: "REL_TIME",
        Target: position,
      }),
    );
  }
  const details = await firstRefusal(steps);
  const wasPlaying = ["PLAYING", "TRANSITIONING"].includes(saved.state);
  const resuming = wasPlaying
    ? await firstRefusal([() => start(client, speaker)])
    : undefined;
  const reason = details ?? resuming;
  return reason ? { lost: "details", reason } : undefined;
}
