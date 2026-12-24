import { z } from "zod";
import { listFavorites } from "../operations/play/favorites";
import { defineSonosTool } from "../sonos-tool";

export const listFavoritesTool = defineSonosTool({
  name: "sonos_list_favorites",
  description: "List the Sonos favorites.",
  effect: "read",
  input: z.strictObject({}),
  run: (_input, client) => listFavorites(client),
});
