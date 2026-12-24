import { z } from "zod";
import { listPlaylists } from "../operations/play/playlists";
import { defineSonosTool } from "../sonos-tool";

export const listPlaylistsTool = defineSonosTool({
  name: "sonos_list_playlists",
  description: "List the Sonos playlists, which are saved queues.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, client) => listPlaylists(client),
});
