import type { Tool } from "@agent-tools/internal";
import { deleteEnvVarTool } from "./delete-env-var";
import { listEnvVarsTool } from "./list-env-vars";
import { setEnvVarTool } from "./set-env-var";

export const envVarTools: readonly Tool[] = [
  listEnvVarsTool,
  setEnvVarTool,
  deleteEnvVarTool,
];
