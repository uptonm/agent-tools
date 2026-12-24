import { z } from "zod";
import { listMusicServices } from "../operations/music-services";
import { defineSonosTool } from "../sonos-tool";

export const listMusicServicesTool = defineSonosTool({
  name: "sonos_list_music_services",
  description:
    "List the music services Sonos can play from. Most of them aren't set up.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, client) => listMusicServices(client),
});
