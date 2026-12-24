import type { Tool } from "@agent-tools/internal";
import { cancelWorkflowTool } from "./cancel-workflow";
import { rerunWorkflowTool } from "./rerun-workflow";
import { startWorkflowTool } from "./start-workflow";

export const buildTools: readonly Tool[] = [
  startWorkflowTool,
  rerunWorkflowTool,
  cancelWorkflowTool,
];
