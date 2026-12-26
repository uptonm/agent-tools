import type { HomeBoxConnector } from "@agent-tools/internal";
import { fields } from "./connect";
import { connection } from "./connection";
import { served } from "./serve";

export const assistant: HomeBoxConnector = {
  ...served,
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
  readsShow: "the cameras and who's at home",
  runsOn: "home-box",
  access: "allow",
  startOnAsk: [
    "assistant_control_lock",
    "assistant_control_cover",
    "assistant_call_service",
    "assistant_run_script",
    "assistant_trigger_automation",
  ],
  fields,
  connection,
  api: () => import("./api"),
};
