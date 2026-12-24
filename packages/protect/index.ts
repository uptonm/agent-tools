import type { HomeBoxConnector } from "@agent-tools/internal";
import { fields } from "./connect";
import { served } from "./serve";

export const protect: HomeBoxConnector = {
  ...served,
  label: "UniFi Protect",
  about: "cameras, doorbells, locks and motion",
  cardText: "Cameras, events and lights.",
  group: "home",
  abilities: {
    look: [
      "See cameras and take pictures",
      "Look through events",
      "See lights, sensors and locks",
    ],
    change: [
      "Move cameras and set night vision",
      "Turn lights on and off",
      "Talk through a camera",
    ],
  },
  runsOn: "home-box",
  access: "off",
  fields,
};
