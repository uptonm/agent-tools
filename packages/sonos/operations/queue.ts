import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { Address, SonosClient } from "../client";
import { browse, type Entry, type Page } from "./didl";
import { readCoordinator } from "./household";
import { enqueue } from "./play/enqueue";
import {
  type Given,
  load,
  queueOf,
  seekToTrack,
  start,
  toPlayable,
} from "./play/playable";
import { readPosition } from "./transport";

const QUEUE = "Q:0";

export const describeTrack = ({
  title,
  artist,
  album,
  uri,
  duration,
}: Entry) => ({
  title,
  artist,
  album,
  duration,
  uri,
});

export async function listQueue(client: SonosClient, room: string, page: Page) {
  const coordinator = await readCoordinator(client, room);
  const { entries, total } = await browse(client, coordinator, QUEUE, page);
  return {
    room: coordinator.name,
    total,
    tracks: entries.map((track, index) => ({
      position: page.start + index + 1,
      ...describeTrack(track),
    })),
  };
}

export async function clearQueue(client: SonosClient, room: string) {
  const coordinator = await readCoordinator(client, room);
  const { total } = await browse(client, coordinator, QUEUE, {
    start: 0,
    limit: 1,
  });
  if (total > 0) {
    await client.tell(coordinator, "AVTransport", "RemoveAllTracksFromQueue");
  }
  return { room: coordinator.name, removed: total };
}

/** The place after the current track, or undefined when the queue isn't what's playing. */
async function placeAfterCurrent(
  client: SonosClient,
  speaker: Address & { uuid: string },
): Promise<number | undefined> {
  const { CurrentURI } = await client.call(
    speaker,
    "AVTransport",
    "GetMediaInfo",
    {},
    z.object({ CurrentURI: z.string() }),
  );
  if (!CurrentURI.startsWith("x-rincon-queue:")) return undefined;
  const { Track } = await readPosition(client, speaker);
  return Track > 0 ? Track + 1 : undefined;
}

export interface NewTrack extends Given {
  /** Right after the current track, instead of at the end. */
  next: boolean;
  play: boolean;
}

export async function addToQueue(
  client: SonosClient,
  room: string,
  { next, play, ...given }: NewTrack,
) {
  const coordinator = await readCoordinator(client, room);
  const playable = await toPlayable(client, coordinator, given);
  const place = next ? await placeAfterCurrent(client, coordinator) : undefined;
  const added = await enqueue(client, coordinator, playable, place);
  if (play) {
    await load(client, coordinator, queueOf(coordinator.uuid));
    await seekToTrack(client, coordinator, added.firstPosition);
    await start(client, coordinator);
  }
  return {
    room: coordinator.name,
    uri: playable.uri,
    ...added,
    playing: play,
  };
}

export async function removeFromQueue(
  client: SonosClient,
  room: string,
  position: number,
) {
  const coordinator = await readCoordinator(client, room);
  const {
    entries: [track],
    total,
  } = await browse(client, coordinator, QUEUE, {
    start: position - 1,
    limit: 1,
  });
  if (!track) {
    throw new ToolError(
      "not_found",
      `Nothing is at position ${position}. The queue in ${coordinator.name} has ${total} tracks.`,
    );
  }
  await client.tell(coordinator, "AVTransport", "RemoveTrackRangeFromQueue", {
    UpdateID: 0,
    StartingIndex: position,
    NumberOfTracks: 1,
  });
  return { room: coordinator.name, position, removed: describeTrack(track) };
}

export async function saveQueue(
  client: SonosClient,
  room: string,
  name: string,
) {
  const coordinator = await readCoordinator(client, room);
  const { AssignedObjectID } = await client.call(
    coordinator,
    "AVTransport",
    "SaveQueue",
    { Title: name, ObjectID: "" },
    z.object({ AssignedObjectID: z.string() }),
  );
  return { room: coordinator.name, playlist: { id: AssignedObjectID, name } };
}
