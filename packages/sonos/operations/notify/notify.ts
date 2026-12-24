import { ToolError } from "@agent-tools/internal";
import type { Address, SonosClient } from "../../client";
import { readRoom } from "../household";
import { asStream, load, start, toWire } from "../play/playable";
import { ifSupported } from "../players";
import { readState } from "../transport";
import { changeVolume } from "../volume";
import { type Restored, restoreState, saveState } from "./saved-state";
import { type HostedSound, hostSound } from "./sound-host";

const POLL_MS = 250;
const MAX_MISSED_POLLS = 5;
/** A sound that is this long stopped without having played won't start anymore. */
const START_WITHIN_MS = 3_000;

type Ending = "finished" | "cut-off" | "never-seen-playing" | "unreachable";

/** Looks a few times a second until the sound is over. */
async function waitForEnd(
  client: SonosClient,
  speaker: Address,
  seconds: number,
): Promise<Ending> {
  const startedAt = Date.now();
  let hasPlayed = false;
  let missed = 0;
  while (Date.now() - startedAt < seconds * 1000) {
    const state = await ifSupported(readState(client, speaker));
    missed = state === undefined ? missed + 1 : 0;
    if (missed === MAX_MISSED_POLLS) return "unreachable";
    if (state === "PLAYING") hasPlayed = true;
    // A link that ends goes back to TRANSITIONING, to try again.
    else if (state && hasPlayed) return "finished";
    else if (state === "STOPPED" && Date.now() - startedAt > START_WITHIN_MS) {
      return "never-seen-playing";
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return "cut-off";
}

export interface Notification {
  /** One of these two. */
  file?: Uint8Array;
  url?: string;
  volume?: number;
  /** How long it may take at most. */
  seconds: number;
}

/** Speakers with a notification on. A second one would save the first as what was on. */
const busy = new Set<string>();

async function playAndRestore(
  client: SonosClient,
  speaker: Address,
  uri: string,
  { volume, seconds }: Notification,
) {
  const saved = await saveState(client, speaker);
  let ending: Ending;
  let restored: Restored;
  try {
    if (volume !== undefined) await changeVolume(client, speaker, volume);
    await load(client, speaker, uri);
    await start(client, speaker);
    ending = await waitForEnd(client, speaker, seconds);
  } finally {
    // A link may never end by itself.
    await ifSupported(client.tell(speaker, "AVTransport", "Stop"));
    restored = await restoreState(client, speaker, saved);
  }
  if (restored?.lost === "sound") {
    throw new ToolError(
      "upstream",
      `The notification ran, but what was on in ${speaker.name} could not be put back. ${restored.reason}`,
    );
  }
  return {
    ending,
    before: { state: saved.state, volume: saved.volume },
    restored: restored ? `Not everything: ${restored.reason}` : "everything",
  };
}

/** Plays a sound in one room, then puts back what was on. */
export async function notify(
  client: SonosClient,
  room: string,
  notification: Notification,
) {
  const speaker = await readRoom(client, room);
  if (busy.has(speaker.uuid)) {
    throw new ToolError(
      "invalid_input",
      `${speaker.name} is still playing another notification. Try again when it's over.`,
    );
  }
  busy.add(speaker.uuid);
  let hosted: HostedSound | undefined;
  try {
    const { file, url = "" } = notification;
    hosted = file && (await hostSound(file, speaker));
    const uri = hosted?.url ?? toWire(asStream(url));
    const played = await playAndRestore(client, speaker, uri, notification);
    return { room: speaker.name, ...played };
  } finally {
    hosted?.close();
    busy.delete(speaker.uuid);
  }
}
