import type { Part } from "@agent-tools/internal";
import { cameraTools } from "./tools/cameras";
import { eventTools } from "./tools/events";
import { lightTools } from "./tools/lights";
import { cameraListTools, listTools } from "./tools/lists";

export const parts: readonly [Part, ...Part[]] = [
  {
    id: "protect/cameras",
    label: "Cameras",
    startsWith: "off",
    tools: [...cameraListTools, ...eventTools, ...cameraTools],
  },
  {
    id: "protect/devices",
    label: "Locks, sensors and lights",
    startsWith: "off",
    tools: [...listTools, ...lightTools],
  },
];
