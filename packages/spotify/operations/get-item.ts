import type { SpotifyClient } from "../client";
import { albumSchema } from "./album";
import { artistSchema } from "./artist";
import { playlistSchema } from "./playlist";
import { trackSchema } from "./track";

export const getTrack = (client: SpotifyClient, id: string) =>
  client.get(`/tracks/${id}`, {}, trackSchema);

export const getAlbum = (client: SpotifyClient, id: string) =>
  client.get(`/albums/${id}`, {}, albumSchema);

export const getArtist = (client: SpotifyClient, id: string) =>
  client.get(`/artists/${id}`, {}, artistSchema);

export const getPlaylist = (client: SpotifyClient, id: string) =>
  client.get(`/playlists/${id}`, {}, playlistSchema);
