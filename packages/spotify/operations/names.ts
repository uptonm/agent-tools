import type { SpotifyClient } from "../client";
import { getAlbum, getArtist, getPlaylist, getTrack } from "./get-item";
import { inBatches } from "./in-batches";

const OPEN_CALLS = 5;

/** What a URI stands for, in words: "Creep by Radiohead". */
async function nameOf(client: SpotifyClient, uri: string): Promise<string> {
  const [, kind, id = ""] = uri.split(":");
  switch (kind) {
    case "track": {
      const { title, artist } = await getTrack(client, id);
      return artist ? `${title} by ${artist}` : title;
    }
    case "album": {
      const { title, artist } = await getAlbum(client, id);
      return `the album ${title} by ${artist}`;
    }
    case "artist":
      return `the artist ${(await getArtist(client, id)).name}`;
    default: {
      const { title, owner } = await getPlaylist(client, id);
      return `the playlist ${title}${owner ? ` by ${owner}` : ""}`;
    }
  }
}

/** For whoever approves a call, who can't tell anything from an ID. */
export const namesOf = (client: SpotifyClient, uris: readonly string[]) =>
  inBatches(uris, OPEN_CALLS, (uri) => nameOf(client, uri));

/** "1 track", "3 tracks" */
export const countOf = ({ length }: readonly string[]) =>
  `${length} track${length === 1 ? "" : "s"}`;

/** One on each line. */
export const listOf = (names: readonly string[]) =>
  names.map((name) => `- ${name}`).join("\n");

/** Which playlist it is, and who sees it. */
export async function describePlaylist(client: SpotifyClient, id: string) {
  const playlist = await getPlaylist(client, id);
  const by = playlist.owner ? ` by ${playlist.owner}` : "";
  const isPublic = playlist.public ? ", which others can see" : "";
  return `${playlist.title}${by}${isPublic}`;
}
