import type { HomeBoxConnector } from "@agent-tools/internal";
import { fields } from "./connect";
import { served } from "./serve";

export const sonos: HomeBoxConnector = {
  ...served,
  api: () => import("./api"),
  label: "Sonos",
  about: "speakers: music, volume and alarms",
  cardText: "Rooms, queue and volume.",
  group: "home",
  abilities: {
    look: [
      "See what's playing and what's next",
      "Search your library and playlists",
      "See alarms",
    ],
    change: [
      "Play, pause and change the volume",
      "Group rooms and change the queue",
      "Set, change and delete alarms",
      "Play a sound in a room",
    ],
  },
  runsOn: "home-box",
  access: "allow",
  fields,
};
