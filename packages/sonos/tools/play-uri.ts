import { z } from "zod";
import { playUri } from "../operations/play/play-uri";
import { defineSonosTool } from "../sonos-tool";
import { groupRoom, spotifyAccount, uri } from "./inputs";

export const playUriTool = defineSonosTool({
  name: "sonos_play_uri",
  title: "Play a link",
  description:
    "Play a stream, a Spotify track or another URI in a Sonos group, instead of what is on. A Spotify track or a playlist replaces the queue. Needs confirm: true.",
  effect: "destructive",
  careful: "Plays any link",
  input: z.strictObject({ room: groupRoom, uri, spotifyAccount }),
  action: ({ room, uri }) => `play ${uri} in ${room}, instead of what is on`,
  run: ({ room, ...given }, client) => playUri(client, room, given),
});
