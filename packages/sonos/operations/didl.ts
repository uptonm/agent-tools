import { z } from "zod";
import type { Address, SonosClient } from "../client";
import { escapeXml, wholeNumber, xmlOf } from "../xml";

/** Text that may come with attributes, or more than once. */
const text = z.preprocess(
  (value) => {
    const first = Array.isArray(value) ? value[0] : value;
    return typeof first === "object" && first !== null && "#text" in first
      ? first["#text"]
      : first;
  },
  z
    .string()
    .optional()
    .catch(undefined)
    .transform((value) => value || null),
);

const entrySchema = z
  .object({
    "@id": z.string().optional(),
    title: text,
    creator: text,
    album: text,
    class: text,
    res: z.unknown().optional(),
    resMD: text,
    streamContent: text,
  })
  .transform(({ "@id": id, res, ...entry }) => ({
    id: id ?? null,
    title: entry.title,
    artist: entry.creator,
    album: entry.album,
    upnpClass: entry.class,
    /** As the speaker sent it, which is how it wants it back. */
    uri: text.parse(res),
    duration: durationSchema.parse(res),
    /** What a favorite needs to play. */
    metadata: entry.resMD,
    /** What a radio station says is on. */
    onAir: entry.streamContent,
  }));

const durationSchema = z.preprocess(
  (value) => (Array.isArray(value) ? value[0] : value),
  z
    .object({ "@duration": z.string() })
    .transform((res) => res["@duration"])
    .nullable()
    .catch(null),
);

export type Entry = z.output<typeof entrySchema>;

const didlSchema = z
  .object({
    "DIDL-Lite": z
      .object({
        container: z.array(entrySchema).default([]),
        item: z.array(entrySchema).default([]),
      })
      .or(z.literal("").transform(() => ({ container: [], item: [] }))),
  })
  .transform(({ "DIDL-Lite": didl }) => [...didl.container, ...didl.item]);

/** The first entry of metadata, when there is any. */
export function readMetadata(metadata: string): Entry | undefined {
  return xmlOf(didlSchema).safeParse(metadata).data?.[0];
}

const browseSchema = z.object({
  Result: xmlOf(didlSchema),
  NumberReturned: wholeNumber,
  TotalMatches: wholeNumber,
});

export interface Page {
  start: number;
  limit: number;
}

/** What is in one of the speaker's folders, such as the queue. */
export async function browse(
  client: SonosClient,
  speaker: Address,
  folder: string,
  { start, limit }: Page,
) {
  const { Result, TotalMatches } = await client.call(
    speaker,
    "ContentDirectory",
    "Browse",
    {
      ObjectID: folder,
      BrowseFlag: "BrowseDirectChildren",
      Filter: "*",
      StartingIndex: start,
      RequestedCount: limit,
      SortCriteria: "",
    },
    browseSchema,
  );
  return { entries: Result, total: TotalMatches };
}

/** Sonos caps a page at 1000, and a list of favorites or playlists well below. */
export const EVERYTHING: Page = { start: 0, limit: 1000 };

export interface Description {
  id: string;
  title?: string;
  parent?: string;
  upnpClass: string;
  /** Says which account plays it. */
  account: string;
}

/** Metadata for something that didn't come with its own. */
export function writeMetadata(described: Description): string {
  const { id, title, parent, upnpClass, account } = described;
  const parentId = parent ? ` parentID="${escapeXml(parent)}"` : "";
  const name =
    title === undefined ? "" : `<dc:title>${escapeXml(title)}</dc:title>`;
  return `<DIDL-Lite xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:upnp="urn:schemas-upnp-org:metadata-1-0/upnp/" xmlns:r="urn:schemas-rinconnetworks-com:metadata-1-0/" xmlns="urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/"><item id="${escapeXml(id)}" restricted="true"${parentId}>${name}<upnp:class>${escapeXml(upnpClass)}</upnp:class><desc id="cdudn" nameSpace="urn:schemas-rinconnetworks-com:metadata-1-0/">${escapeXml(account)}</desc></item></DIDL-Lite>`;
}
