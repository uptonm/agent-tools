import type { HomeBoxConnector } from "@agent-tools/internal";
import { isHomeAssistant } from "./client";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/config";
import { tools } from "./tools";

export const assistant: HomeBoxConnector = {
  service: "assistant",
  label: "Home Assistant",
  about: "the home: lights, heating, switches, locks, sensors and to-do lists",
  cardText: "Lights, climate and automations.",
  group: "home",
  abilities: {
    look: [
      "See lights, sensors and history",
      "See calendars, lists and camera pictures",
    ],
    change: [
      "Control lights, switches and climate",
      "Keep to-do lists and calendars",
      "Run scenes, scripts and automations",
      "Open covers and unlock doors",
      "Send notifications, and all else it can do",
    ],
  },
  runsOn: "home-box",
  access: "allow",
  fields,
  find: { addressOn: (host) => `http://${host}:8123`, isAt: isHomeAssistant },
  connection,
  tools,
  status: async (context) => checkStatus(await connect(context)),
};
