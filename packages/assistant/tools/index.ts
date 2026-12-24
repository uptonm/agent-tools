import type { Tool } from "@agent-tools/internal";
import { activateSceneTool } from "./activate-scene";
import { addTodoItemTool } from "./add-todo-item";
import { callServiceTool } from "./call-service";
import { controlClimateTool } from "./control-climate";
import { controlCoverTool } from "./control-cover";
import { controlLightTool } from "./control-light";
import { controlLockTool } from "./control-lock";
import { controlSwitchTool } from "./control-switch";
import { createCalendarEventTool } from "./create-calendar-event";
import { getCameraSnapshotTool } from "./get-camera-snapshot";
import { getConfigTool } from "./get-config";
import { getErrorLogTool } from "./get-error-log";
import { getHistoryTool } from "./get-history";
import { getStateTool } from "./get-state";
import { listCalendarEventsTool } from "./list-calendar-events";
import { listCalendarsTool } from "./list-calendars";
import { listEventsTool } from "./list-events";
import { listHelpersTool } from "./list-helpers";
import { listLogbookTool } from "./list-logbook";
import { listNotificationTargetsTool } from "./list-notification-targets";
import { listRoomsTool } from "./list-rooms";
import { listServicesTool } from "./list-services";
import { listStatesTool } from "./list-states";
import { listTodoItemsTool } from "./list-todo-items";
import { removeTodoItemTool } from "./remove-todo-item";
import { renderTemplateTool } from "./render-template";
import { runScriptTool } from "./run-script";
import { searchStatesTool } from "./search-states";
import { sendNotificationTool } from "./send-notification";
import { setHelperTool } from "./set-helper";
import { setStateTool } from "./set-state";
import { switchAutomationTool } from "./switch-automation";
import { triggerAutomationTool } from "./trigger-automation";
import { updateTodoItemTool } from "./update-todo-item";

export const tools: readonly Tool[] = [
  controlLightTool,
  activateSceneTool,
  listRoomsTool,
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
  listTodoItemsTool,
  addTodoItemTool,
  updateTodoItemTool,
  removeTodoItemTool,
  listHelpersTool,
  setHelperTool,
  switchAutomationTool,
  createCalendarEventTool,
  listNotificationTargetsTool,
  sendNotificationTool,
  controlCoverTool,
  controlLockTool,
];
