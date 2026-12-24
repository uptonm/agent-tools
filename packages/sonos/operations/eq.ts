import { z } from "zod";
import type { Address, SonosClient } from "../client";
import { flag, wholeNumber } from "../xml";
import { readRoom } from "./household";
import { ifSupported } from "./players";
import { changeVolume, readVolume } from "./volume";

/** What Sonos calls the settings that only home theater speakers have. */
const NIGHT_MODE = "NightMode";
const SPEECH = "DialogLevel";

async function readEq(client: SonosClient, speaker: Address) {
  const ask = <Schema extends z.ZodType>(
    action: string,
    args: Record<string, string>,
    answer: Schema,
  ) =>
    ifSupported(client.call(speaker, "RenderingControl", action, args, answer));
  const value = z.object({ CurrentValue: flag });
  const [bass, treble, loudness, left, right, nightMode, speech] =
    await Promise.all([
      ask("GetBass", {}, z.object({ CurrentBass: wholeNumber })),
      ask("GetTreble", {}, z.object({ CurrentTreble: wholeNumber })),
      ask(
        "GetLoudness",
        { Channel: "Master" },
        z.object({ CurrentLoudness: flag }),
      ),
      ifSupported(readVolume(client, speaker, "LF")),
      ifSupported(readVolume(client, speaker, "RF")),
      ask("GetEQ", { EQType: NIGHT_MODE }, value),
      ask("GetEQ", { EQType: SPEECH }, value),
    ]);
  return {
    bass: bass?.CurrentBass ?? null,
    treble: treble?.CurrentTreble ?? null,
    loudness: loudness?.CurrentLoudness ?? null,
    balance: left === undefined || right === undefined ? null : right - left,
    nightMode: nightMode?.CurrentValue ?? null,
    speech: speech?.CurrentValue ?? null,
  };
}

/** Null for what this model doesn't have. */
export async function getEq(client: SonosClient, room: string) {
  const speaker = await readRoom(client, room);
  return { room: speaker.name, ...(await readEq(client, speaker)) };
}

export interface EqChanges {
  bass?: number;
  treble?: number;
  loudness?: boolean;
  /** From -100, only left, to 100, only right. */
  balance?: number;
  nightMode?: boolean;
  speech?: boolean;
}

/** Leaves alone what isn't given. */
export async function setEq(
  client: SonosClient,
  room: string,
  changes: EqChanges,
) {
  const speaker = await readRoom(client, room);
  const before = await readEq(client, speaker);
  const { bass, treble, loudness, balance, nightMode, speech } = changes;
  const set = (
    action: string,
    args: Record<string, string | number | boolean>,
  ) => client.tell(speaker, "RenderingControl", action, args);

  if (bass !== undefined) await set("SetBass", { DesiredBass: bass });
  if (treble !== undefined) await set("SetTreble", { DesiredTreble: treble });
  if (loudness !== undefined) {
    await set("SetLoudness", { Channel: "Master", DesiredLoudness: loudness });
  }
  if (balance !== undefined) {
    // Sonos has no balance, only a volume for each side.
    await changeVolume(client, speaker, 100 - Math.max(0, balance), "LF");
    await changeVolume(client, speaker, 100 + Math.min(0, balance), "RF");
  }
  if (nightMode !== undefined) {
    await set("SetEQ", { EQType: NIGHT_MODE, DesiredValue: nightMode });
  }
  if (speech !== undefined) {
    await set("SetEQ", { EQType: SPEECH, DesiredValue: speech });
  }
  return { room: speaker.name, changed: changes, before };
}
