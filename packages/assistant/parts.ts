import type { Part } from "@agent-tools/internal";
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

export const parts: readonly [Part, ...Part[]] = [
  {
    id: "assistant/lights",
    label: "Lights and scenes",
    startsWith: "allow",
    tools: [controlLightTool, activateSceneTool],
  },
  {
    id: "assistant/home",
    label: "Everything else",
    startsWith: "ask",
    tools: [
      listStatesTool,
      searchStatesTool,
      getStateTool,
      setStateTool,
      controlSwitchTool,
      controlClimateTool,
      runScriptTool,
      callServiceTool,
      listServicesTool,
      listEventsTool,
      listCalendarsTool,
      listCalendarEventsTool,
      getConfigTool,
      triggerAutomationTool,
      getHistoryTool,
      listLogbookTool,
    ],
  },
  {
    id: "assistant/cameras",
    label: "Cameras",
    startsWith: "off",
    tools: [getCameraSnapshotTool],
  },
  {
    // A template can read everything, a key to a camera's picture included.
    // The log holds whatever an integration writes there.
    id: "assistant/templates",
    label: "Templates and logs",
    startsWith: "off",
    tools: [renderTemplateTool, getErrorLogTool],
  },
];
