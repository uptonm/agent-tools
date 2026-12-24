import { ToolError } from "@agent-tools/internal";
import { z } from "zod";
import type { Address, SonosClient } from "../../client";
import { readAnyone } from "../household";
import { musicServicesSchema } from "../music-services";

/** From a real household: Sonos fills in the metadata when it gets these flags and none. */
const TRACK_FLAGS = 8224;
const TRACK = /^spotify:track:[A-Za-z0-9]{22}$/;
const LINK =
  /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?([a-z]+)\/([A-Za-z0-9]+)/i;

/** `spotify:track:...` for a link or URI from Spotify. Undefined for anything else. */
export function readSpotifyTrack(uri: string): string | undefined {
  const link = LINK.exec(uri);
  const track = link ? `spotify:${link[1]?.toLowerCase()}:${link[2]}` : uri;
  if (TRACK.test(track)) return track;
  if (!link && !/^(spotify:|https?:\/\/open\.spotify\.com)/i.test(uri)) {
    return undefined;
  }
  throw new ToolError(
    "invalid_input",
    "Sonos can only play single tracks from Spotify this way, not albums, playlists or artists. Give a track's link or URI, or save the album or playlist as a Sonos favorite and play that.",
  );
}

export interface SpotifyAccount {
  /** The number Sonos has for Spotify. */
  serviceId: number;
  /** The number this household has for the account. */
  account: number;
}

/**
 * Sonos lists the household's accounts as one number each: the service's id
 * times 256, plus the account's own number.
 */
async function readAccounts(
  client: SonosClient,
  speaker: Address,
): Promise<SpotifyAccount[]> {
  const { AvailableServiceDescriptorList: services, ...answer } =
    await client.call(
      speaker,
      "MusicServices",
      "ListAvailableServices",
      {},
      musicServicesSchema.extend({ AvailableServiceTypeList: z.string() }),
    );
  const spotify = services.find(({ name }) => name === "Spotify");
  if (!spotify) return [];
  return answer.AvailableServiceTypeList.split(",")
    .map(Number)
    .filter((type) => Math.floor(type / 256) === spotify.id)
    .map((type) => ({ serviceId: spotify.id, account: type % 256 }));
}

export async function listSpotifyAccounts(client: SonosClient) {
  return { accounts: await readAccounts(client, await readAnyone(client)) };
}

/** The household's only account, or the one asked for. */
async function pickAccount(
  client: SonosClient,
  speaker: Address,
  wanted: number | undefined,
): Promise<SpotifyAccount> {
  const accounts = await readAccounts(client, speaker);
  const numbers = accounts.map(({ account }) => account).join(", ");
  if (accounts.length === 0) {
    throw new ToolError(
      "not_found",
      "Spotify isn't set up on this Sonos household. Add it in the Sonos app.",
    );
  }
  const [match, ...others] =
    wanted === undefined
      ? accounts
      : accounts.filter(({ account }) => account === wanted);
  if (!match) {
    throw new ToolError(
      "not_found",
      `Sonos has no Spotify account ${wanted}. Use: ${numbers}.`,
    );
  }
  if (others.length > 0) {
    throw new ToolError(
      "ambiguous",
      `Sonos has several Spotify accounts, so say which: ${numbers}.`,
    );
  }
  return match;
}

export async function spotifyTrackUri(
  client: SonosClient,
  speaker: Address,
  track: string,
  wanted: number | undefined,
): Promise<string> {
  const { serviceId, account } = await pickAccount(client, speaker, wanted);
  return `x-sonos-spotify:${track}?sid=${serviceId}&flags=${TRACK_FLAGS}&sn=${account}`;
}
