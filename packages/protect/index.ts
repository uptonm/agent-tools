import type { HomeBoxConnector } from "@agent-tools/internal";
import { fields } from "./connect";
import { served } from "./serve";

export const protect: HomeBoxConnector = {
  ...served,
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
};
