import { z } from "zod";
import { listSpotifyAccounts } from "../operations/play/spotify";
import { defineSonosTool } from "../sonos-tool";

export const listSpotifyAccountsTool = defineSonosTool({
  name: "sonos_list_spotify_accounts",
  description:
    "List the Spotify accounts on this Sonos household, for the tools that take a spotifyAccount.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, client) => listSpotifyAccounts(client),
});
