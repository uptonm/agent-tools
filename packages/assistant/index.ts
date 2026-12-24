import type { HomeBoxConnector } from "@agent-tools/internal";
import { isHomeAssistant } from "./client";
import { connect, fields } from "./connect";
import { connection } from "./connection";
import { checkStatus } from "./operations/config";
import { activateSceneTool } from "./tools/activate-scene";
import { callServiceTool } from "./tools/call-service";
import { controlClimateTool } from "./tools/control-climate";
import { controlLightTool } from "./tools/control-light";
import { controlSwitchTool } from "./tools/control-switch";
import { getCameraSnapshotTool } from "./tools/get-camera-snapshot";
import { getConfigTool } from "./tools/get-config";
import { getErrorLogTool } from "./tools/get-error-log";
import { getHistoryTool } from "./tools/get-history";
import { getStateTool } from "./tools/get-state";
import { listCalendarEventsTool } from "./tools/list-calendar-events";
import { listCalendarsTool } from "./tools/list-calendars";
import { listEventsTool } from "./tools/list-events";
import { listLogbookTool } from "./tools/list-logbook";
import { listServicesTool } from "./tools/list-services";
import { listStatesTool } from "./tools/list-states";
import { renderTemplateTool } from "./tools/render-template";
import { runScriptTool } from "./tools/run-script";
import { searchStatesTool } from "./tools/search-states";
import { setStateTool } from "./tools/set-state";
import { triggerAutomationTool } from "./tools/trigger-automation";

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
  fields,
  find: { addressOn: (host) => `http://${host}:8123`, isAt: isHomeAssistant },
  connection,
  tools: [
    listStatesTool,
    searchStatesTool,
    getStateTool,
    setStateTool,
    controlLightTool,
    controlSwitchTool,
    controlClimateTool,
    activateSceneTool,
    runScriptTool,
    callServiceTool,
    listServicesTool,
    listEventsTool,
    listCalendarsTool,
    listCalendarEventsTool,
    renderTemplateTool,
    getCameraSnapshotTool,
    getErrorLogTool,
    getConfigTool,
    triggerAutomationTool,
    getHistoryTool,
    listLogbookTool,
  ],
  status: async (context) => checkStatus(await connect(context)),
};
