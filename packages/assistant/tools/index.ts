import type { Tool } from "@agent-tools/internal";
import { activateSceneTool } from "./activate-scene";
import { callServiceTool } from "./call-service";
import { controlClimateTool } from "./control-climate";
import { controlLightTool } from "./control-light";
import { controlSwitchTool } from "./control-switch";
import { getCameraSnapshotTool } from "./get-camera-snapshot";
import { getConfigTool } from "./get-config";
import { getErrorLogTool } from "./get-error-log";
import { getHistoryTool } from "./get-history";
import { getStateTool } from "./get-state";
import { listCalendarEventsTool } from "./list-calendar-events";
import { listCalendarsTool } from "./list-calendars";
import { listEventsTool } from "./list-events";
import { listLogbookTool } from "./list-logbook";
import { listServicesTool } from "./list-services";
import { listStatesTool } from "./list-states";
import { renderTemplateTool } from "./render-template";
import { runScriptTool } from "./run-script";
import { searchStatesTool } from "./search-states";
import { setStateTool } from "./set-state";
import { triggerAutomationTool } from "./trigger-automation";

export const tools: readonly Tool[] = [
  controlLightTool,
  activateSceneTool,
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
  getCameraSnapshotTool,
  renderTemplateTool,
  getErrorLogTool,
];
