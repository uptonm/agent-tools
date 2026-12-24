import { z } from "zod";
import { getPlayer } from "../operations/players";
import { defineSonosTool } from "../sonos-tool";
import { room } from "./inputs";

export const getPlayerTool = defineSonosTool({
  name: "sonos_get_player",
  description:
    "Get one Sonos speaker in full: model, software, serial number, addresses, status light and group.",
  effect: "read",
  input: z.strictObject({ room }),
  run: ({ room }, client) => getPlayer(client, room),
});
