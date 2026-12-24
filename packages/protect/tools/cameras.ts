import { z } from "zod";
import {
  DIRECTIONS,
  INFRARED_MODES,
  moveCamera,
  openTalkback,
  setInfrared,
  setSpotlight,
} from "../operations/camera-controls";
import { LARGE_WIDTH, takeSnapshot } from "../operations/snapshot";
import { defineProtectTool } from "../protect-tool";
import { exactRefTo, refTo } from "./inputs";

const camera = exactRefTo("camera");

export const cameraTools = [
  defineProtectTool({
    name: "protect_take_snapshot",
    description: "Take a picture with a UniFi Protect camera and return it.",
    effect: "read",
    alwaysAsks: true,
    returnsFile: true,
    input: z.strictObject({
      camera: refTo("camera"),
      width: z
        .int()
        .min(64)
        .max(7680)
        .optional()
        .describe(
          `Width in pixels, for a smaller picture. Full size when missing. With only an API key there are two sizes, and this picks the small one below ${LARGE_WIDTH}.`,
        ),
    }),
    action: ({ camera }) => `take a picture with camera ${camera}`,
    run: (input, client) => takeSnapshot(client, input.camera, input.width),
  }),
  defineProtectTool({
    name: "protect_move_camera",
    description:
      "Turn a UniFi Protect camera that can pan and tilt about 10 degrees, or back to its home position. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      camera,
      direction: z.enum(DIRECTIONS).describe("Which way to turn."),
    }),
    action: ({ camera, direction }) => `turn camera ${camera} ${direction}`,
    run: (input, client) => moveCamera(client, input.camera, input.direction),
  }),
  defineProtectTool({
    name: "protect_set_infrared",
    description:
      "Set the infrared night light of a UniFi Protect camera. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      camera,
      state: z.enum(INFRARED_MODES).describe("auto follows the daylight."),
    }),
    action: ({ camera, state }) =>
      `set infrared of camera ${camera} to ${state}`,
    run: (input, client) => setInfrared(client, input.camera, input.state),
  }),
  defineProtectTool({
    name: "protect_set_spotlight",
    description:
      "Switch the flood light of a UniFi Protect camera. On a camera without one, this switches its status light. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({
      camera,
      state: z.enum(["on", "off"]).describe("on or off."),
    }),
    action: ({ camera, state }) =>
      `turn the light of camera ${camera} ${state}`,
    run: (input, client) =>
      setSpotlight(client, input.camera, input.state === "on"),
  }),
  defineProtectTool({
    name: "protect_open_talkback",
    description:
      "Open two-way audio on a UniFi Protect camera. Returns an address on the home network that plays what it's sent out loud. Needs confirm: true.",
    effect: "destructive",
    alwaysAsks: true,
    input: z.strictObject({ camera }),
    action: ({ camera }) => `open the speaker of camera ${camera}`,
    run: (input, client) => openTalkback(client, input.camera),
  }),
];
