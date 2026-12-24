import type { HomeBoxConnector } from "@agent-tools/internal";
import { connect, fields } from "./connect";
import { checkStatus } from "./operations/status";
import { parts } from "./parts";

export const sonos: HomeBoxConnector = {
  service: "sonos",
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
      "Turn alarms on and off",
      "Play a sound in a room",
    ],
  },
  runsOn: "home-box",
  access: parts,
  fields,
  tools: parts.flatMap(({ tools }) => tools),
  status: async (context) => checkStatus(await connect(context)),
};
