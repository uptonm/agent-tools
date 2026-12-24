import { z } from "zod";
import { listPlayers } from "../operations/players";
import { defineSonosTool } from "../sonos-tool";

export const listPlayersTool = defineSonosTool({
  name: "sonos_list_players",
  description:
    "List every Sonos speaker with its room, address and group. Hidden speakers follow another one in their room, such as a stereo pair's second half.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, client) => listPlayers(client),
});
