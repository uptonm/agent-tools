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
  readsShow: "the cameras",
  runsOn: "home-box",
  access: "off",
  fields,
  api: () => import("./api"),
  keyPage: {
    open: "/protect/integrations/",
    steps: [
      "Sign in as the console’s owner or as a Super Admin.",
      "Name the key Agent Tools, and press Create API Key.",
      "Copy the key. Protect shows it only once.",
    ],
    elsewhere:
      "Not there? Older versions have it under Settings, Control Plane, Integrations.",
    bringsBack: ["apiKey"],
    sameAs: "unifi",
  },
};
