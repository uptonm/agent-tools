import { z } from "zod";
import { getPlaylist } from "../operations/play/playlists";
import { defineSonosTool } from "../sonos-tool";
import { paging, text } from "./inputs";

export const getPlaylistTool = defineSonosTool({
  name: "sonos_get_playlist",
  description: "List the tracks of a Sonos playlist.",
  effect: "read",
  input: z.strictObject({
    name: text().describe("The playlist's exact name, in any case."),
    ...paging,
  }),
  run: ({ name, ...page }, client) => getPlaylist(client, name, page),
});
