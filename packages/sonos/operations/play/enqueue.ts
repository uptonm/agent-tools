import { z } from "zod";
import type { Address, SonosClient } from "../../client";
import { wholeNumber } from "../../xml";
import type { Playable } from "./playable";

const addedSchema = z
  .object({
    FirstTrackNumberEnqueued: wholeNumber,
    NumTracksAdded: wholeNumber,
    NewQueueLength: wholeNumber,
  })
  .transform((added) => ({
    firstPosition: added.FirstTrackNumberEnqueued,
    tracksAdded: added.NumTracksAdded,
    queueLength: added.NewQueueLength,
  }));

/** Adds to the queue: before `position`, or at the end without one. */
export const enqueue = (
  client: SonosClient,
  speaker: Address,
  { uri, metadata }: Playable,
  position = 0,
) =>
  client.call(
    speaker,
    "AVTransport",
    "AddURIToQueue",
    {
      EnqueuedURI: uri,
      EnqueuedURIMetaData: metadata,
      DesiredFirstTrackNumberEnqueued: position,
      // Only counts when shuffling, where a position means nothing.
      EnqueueAsNext: position > 0,
    },
    addedSchema,
  );
