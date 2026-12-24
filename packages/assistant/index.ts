import type { HomeBoxConnector } from "@agent-tools/internal";
import { fields } from "./connect";
import { connection } from "./connection";
import { served } from "./serve";

export const assistant: HomeBoxConnector = {
  ...served,
  label: "Home Assistant",
  about: "the home: lights, heating, switches and sensors",
  cardText: "Lights, climate and automations.",
  group: "home",
  abilities: {
    look: [
      "See lights, sensors and history",
      "See calendars and camera pictures",
    ],
    change: [
      "Control lights, switches and climate",
      "Run scenes, scripts and automations",
      "Do anything else it can, such as unlock a door",
    ],
  },
  evenOnLook: "it sees who's at home",
  runsOn: "home-box",
  access: "allow",
  fields,
  connection,
};
