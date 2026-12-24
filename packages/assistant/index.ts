import type { HomeBoxConnector } from "@agent-tools/internal";
import { isHomeAssistant } from "./client";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/config";
import { parts } from "./parts";

export const assistant: HomeBoxConnector = {
  service: "assistant",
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
  runsOn: "home-box",
  access: parts,
  fields,
  find: { addressOn: (host) => `http://${host}:8123`, isAt: isHomeAssistant },
  connection,
  tools: parts.flatMap(({ tools }) => tools),
  status: async (context) => checkStatus(await connect(context)),
};
