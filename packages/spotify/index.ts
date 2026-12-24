import type { Connector } from "@agent-tools/internal";
import { connect } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/status";
import { parts } from "./parts";

export const spotify: Connector = {
  service: "spotify",
  label: "Spotify",
  about: "songs, albums, artists, playlists and what's playing",
  cardText: "Music, playlists and playback.",
  group: "home",
  abilities: {
    look: [
      "Search songs, albums and artists",
      "See what's playing, and on which device",
      "See your playlists and Liked Songs",
    ],
    change: [
      "Play, pause, skip and set the volume",
      "Make playlists and change them",
      "Like songs and follow artists",
    ],
  },
  runsOn: "hosted",
  access: parts,
  fields: {},
  connection,
  tools: parts.flatMap(({ tools }) => tools),
  status: async (context) => checkStatus(await connect(context)),
};
