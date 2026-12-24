import type { SonosClient } from "../client";
import { browse, type Page } from "./didl";
import { readAnyone } from "./household";

export const LIBRARY_CATEGORIES = [
  "artists",
  "albumartists",
  "albums",
  "genres",
  "composers",
  "tracks",
  "playlists",
] as const;
export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number];

const FOLDERS: Record<LibraryCategory, string> = {
  artists: "A:ARTIST",
  albumartists: "A:ALBUMARTIST",
  albums: "A:ALBUM",
  genres: "A:GENRE",
  composers: "A:COMPOSER",
  tracks: "A:TRACKS",
  playlists: "A:PLAYLISTS",
};

async function readFolder(client: SonosClient, folder: string, page: Page) {
  const speaker = await readAnyone(client);
  const { entries, total } = await browse(client, speaker, folder, page);
  return {
    folder,
    total,
    items: entries.map(({ id, title, artist, album, uri, upnpClass }) => ({
      id,
      title,
      artist,
      album,
      uri,
      upnpClass,
    })),
  };
}

/** A category, or something in it by the id an earlier answer gave. */
export const browseLibrary = (
  client: SonosClient,
  category: LibraryCategory,
  id: string | undefined,
  page: Page,
) => readFolder(client, id ?? FOLDERS[category], page);

/** Sonos searches a category when the text follows its name. */
export const searchLibrary = (
  client: SonosClient,
  category: LibraryCategory,
  query: string,
  page: Page,
) => readFolder(client, `${FOLDERS[category]}:${query}`, page);
