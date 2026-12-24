import type { Tool } from "@agent-tools/internal";
import { cameraTools } from "./cameras";
import { eventTools } from "./events";
import { lightTools } from "./lights";
import { cameraListTools, listTools } from "./lists";

export const tools: readonly Tool[] = [
  ...cameraListTools,
  ...eventTools,
  ...cameraTools,
  ...listTools,
  ...lightTools,
];
