import type { HomeBoxConnector } from "@agent-tools/internal";
import { isSurelyProtect } from "./client";
import { connect, fields } from "./connect";
import { checkStatus } from "./operations/status";
import { tools } from "./tools";

export const protect: HomeBoxConnector = {
  service: "protect",
  label: "UniFi Protect",
  about: "cameras, doorbells, locks, motion and the alarm",
  cardText: "Cameras, events and the alarm.",
  group: "home",
  abilities: {
    look: [
      "See cameras and take pictures",
      "Look through events",
      "See lights, sensors, locks and the alarm",
    ],
    change: [
      "Move cameras and set night vision",
      "Turn lights on and off",
      "Talk through a camera, write on a doorbell",
      "Turn the alarm on and off",
    ],
  },
  runsOn: "home-box",
  access: "off",
  fields,
  find: { addressOn: (host) => `https://${host}`, isAt: isSurelyProtect },
  tools,
  status: async (context) => checkStatus(await connect(context)),
};
