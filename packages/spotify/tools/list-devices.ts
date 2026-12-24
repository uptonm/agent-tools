import { z } from "zod";
import { listDevices } from "../operations/devices";
import { defineSpotifyTool } from "../spotify-tool";

export const listDevicesTool = defineSpotifyTool({
  name: "spotify_list_devices",
  description:
    "List the devices that my Spotify is open on, such as a phone or a speaker. One that's closed isn't listed.",
  effect: "read",
  input: z.strictObject({}),
  run: async (_, { client }) => ({ devices: await listDevices(client) }),
});
