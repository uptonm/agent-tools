import { z } from "zod";
import { describeToggle, setLight } from "../operations/lights";
import { definePreviewedTool, defineProtectTool } from "../protect-tool";
import { exactRefTo } from "./inputs";

const light = exactRefTo("light");

const brightness = z
  .int()
  .min(1)
  .max(100)
  .optional()
  .describe("Percent. Protect rounds it to one of six steps.");

export const lightTools = [
  defineProtectTool({
    name: "protect_turn_on_light",
    description: "Turn a UniFi Protect light on. Needs confirm: true.",
    effect: "destructive",
    careful: "Others see it",
    input: z.strictObject({ light, brightness }),
    action: ({ light }) => `turn on light ${light}`,
    run: (input, client) =>
      setLight(client, input.light, {
        isOn: true,
        brightness: input.brightness,
      }),
  }),
  defineProtectTool({
    name: "protect_turn_off_light",
    description: "Turn a UniFi Protect light off. Needs confirm: true.",
    effect: "destructive",
    careful: "Others see it",
    input: z.strictObject({ light }),
    action: ({ light }) => `turn off light ${light}`,
    run: (input, client) => setLight(client, input.light, { isOn: false }),
  }),
  definePreviewedTool({
    name: "protect_toggle_light",
    description:
      "Turn a UniFi Protect light on if it's off, and off if it's on. Needs confirm: true.",
    effect: "destructive",
    careful: "Others see it",
    input: z.strictObject({
      light,
      brightness: brightness.describe(
        "Percent, for when it turns on. Protect rounds it to one of six steps.",
      ),
    }),
    action: ({ light }) => `toggle light ${light}`,
    preview: ({ light }, client) => describeToggle(client, light),
    run: (input, client) =>
      setLight(client, input.light, { brightness: input.brightness }),
  }),
];
