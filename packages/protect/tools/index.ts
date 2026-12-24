import type { Tool } from "@agent-tools/internal";
import { alarmTools } from "./alarm";
import { cameraTools } from "./cameras";
import { doorbellTools } from "./doorbell";
import { eventTools } from "./events";
import { lightTools } from "./lights";
import { cameraListTools, listTools } from "./lists";

export const tools: readonly Tool[] = [
  ...cameraListTools,
  ...eventTools,
  ...cameraTools,
  ...listTools,
  ...lightTools,
  ...doorbellTools,
  ...alarmTools,
];
