import { z } from "zod";
import { defineAssistantTool } from "../assistant-tool";
import { takeSnapshot } from "../operations/camera";
import { looseRef } from "./inputs";

export const getCameraSnapshotTool = defineAssistantTool({
  name: "assistant_get_camera_snapshot",
  description: "Get the current picture from a camera in Home Assistant.",
  effect: "read",
  alwaysAsks: true,
  returnsFile: true,
  input: z.strictObject({ camera: looseRef("camera") }),
  action: ({ camera }) => `get the current picture of ${camera}`,
  run: ({ camera }, client) => takeSnapshot(client, camera),
});
