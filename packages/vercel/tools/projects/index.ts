import type { Tool } from "@agent-tools/internal";
import { createProjectTool } from "./create-project";
import { deleteProjectTool } from "./delete-project";
import { pauseProjectTool } from "./pause-project";
import { unpauseProjectTool } from "./unpause-project";
import { updateProjectTool } from "./update-project";

export const projectTools: readonly Tool[] = [
  createProjectTool,
  updateProjectTool,
  pauseProjectTool,
  unpauseProjectTool,
  deleteProjectTool,
];
